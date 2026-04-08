import { DataSetElement, DataValue, CompletenessScore, CompletenessScores, CompletenessCategory, GroupScore } from '../types/dhis2';
import { DHIS2Api } from './dhis2Api';
import { devLog, isDevMode } from '../utils/dev';
import { SECTION_GROUPS, UNGROUPED_GROUP_NAME } from '../config/completenessGroups';

export class CompletenessCalculator {
  // ─── Tuneable constants ───────────────────────────────────────────────────

  /** Number of org units processed in parallel per API batch. */
  private static readonly BATCH_SIZE = 5;

  // ─── Category thresholds ─────────────────────────────────────────────────

  private static categorizeScore(score: number): CompletenessCategory {
    if (score < 20) return '0-20%';
    if (score < 40) return '20-40%';
    if (score < 60) return '40-60%';
    if (score < 80) return '60-80%';
    return '80-100%';
  }

  // ─── Section → group mapping ──────────────────────────────────────────────

  /**
   * Builds a lowercase lookup from section displayName → group name.
   * Matching is case-insensitive at call time.
   */
  private static buildSectionToGroupMap(): Map<string, string> {
    const map = new Map<string, string>();
    for (const group of SECTION_GROUPS) {
      for (const sectionName of group.sections) {
        map.set(sectionName.toLowerCase(), group.name);
      }
    }
    return map;
  }

  /**
   * Partitions data elements into their configured groups.
   * In debug mode, unmatched elements land in UNGROUPED_GROUP_NAME ("Other")
   * so they are visible for diagnosis.
   * In production mode, unmatched elements are silently skipped.
   */
  private static groupDataElements(
    dataElements: DataSetElement[],
    sectionToGroup: Map<string, string>
  ): Map<string, DataSetElement[]> {
    const grouped = new Map<string, DataSetElement[]>();
    const debugMode = isDevMode();

    for (const el of dataElements) {
      const sectionDisplay = el.section?.displayName ?? el.section?.name ?? '';
      const groupName = sectionToGroup.get(sectionDisplay.toLowerCase());

      if (!groupName) {
        if (debugMode) {
          // Collect unmatched elements under "Other" so they can be identified
          if (!grouped.has(UNGROUPED_GROUP_NAME)) grouped.set(UNGROUPED_GROUP_NAME, []);
          grouped.get(UNGROUPED_GROUP_NAME)!.push(el);
          devLog.warn(`⚠️ Section not mapped to any group: "${sectionDisplay}" (element: ${el.dataElement.displayName})`);
        }
        continue;
      }

      if (!grouped.has(groupName)) grouped.set(groupName, []);
      grouped.get(groupName)!.push(el);
    }

    return grouped;
  }

  // ─── Value helpers ────────────────────────────────────────────────────────

  private static isAnswered(dv: DataValue | undefined): boolean {
    return !!dv && dv.value !== null && dv.value !== undefined && dv.value !== '';
  }

  // ─── Main calculation ─────────────────────────────────────────────────────

  static async calculateCompleteness(
    orgUnitId: string,
    period: string,
    dataSetId: string,
    dataElements: DataSetElement[]
  ): Promise<CompletenessScore> {
    try {
      devLog.log(`📊 Calculating completeness for orgUnit: ${orgUnitId}, period: ${period}`);

      const sectionToGroup = this.buildSectionToGroupMap();
      const elementsByGroup = this.groupDataElements(dataElements, sectionToGroup);
      const prevPeriod = (parseInt(period) - 1).toString();
      const allElementIds = dataElements.map(e => e.dataElement.id);

      // Two API calls: current period and previous reporting year
      const [currentValues, prevValues] = await Promise.all([
        DHIS2Api.getDataValues(orgUnitId, period, dataSetId, allElementIds),
        DHIS2Api.getDataValues(orgUnitId, prevPeriod, dataSetId, allElementIds),
      ]);

      // Index by dataElement id for O(1) lookup
      const currentById = new Map<string, DataValue>(currentValues.map(dv => [dv.dataElement, dv]));
      const prevById    = new Map<string, DataValue>(prevValues.map(dv => [dv.dataElement, dv]));

      // Score each group
      const groupScores: GroupScore[] = [];
      let totalAnswered  = 0;
      let totalQuestions = 0;
      let totalPrev      = 0;

      for (const [groupName, elements] of elementsByGroup) {
        let currentAnswered  = 0;
        let prevYearAnswered = 0;

        for (const el of elements) {
          if (this.isAnswered(currentById.get(el.dataElement.id))) currentAnswered++;
          if (this.isAnswered(prevById.get(el.dataElement.id)))    prevYearAnswered++;
        }

        const roughScore   = elements.length > 0
          ? Math.round((currentAnswered / elements.length) * 100)
          : 0;
        const nuancedScore = prevYearAnswered > 0
          ? Math.round((currentAnswered / prevYearAnswered) * 100)
          : 0;

        groupScores.push({
          groupName,
          totalQuestions:  elements.length,
          currentAnswered,
          roughScore,
          prevYearAnswered,
          nuancedScore,
          hasPriorData: prevYearAnswered > 0,
        });

        totalAnswered  += currentAnswered;
        totalQuestions += elements.length;
        totalPrev      += prevYearAnswered;
      }

      // Sort groups to match the order declared in SECTION_GROUPS (ungrouped last)
      const groupOrder = [...SECTION_GROUPS.map(g => g.name), UNGROUPED_GROUP_NAME];
      groupScores.sort((a, b) => {
        const ai = groupOrder.indexOf(a.groupName);
        const bi = groupOrder.indexOf(b.groupName);
        return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
      });

      const overallRoughScore   = totalQuestions > 0 ? Math.round((totalAnswered / totalQuestions) * 100) : 0;
      const overallNuancedScore = totalPrev > 0       ? Math.round((totalAnswered / totalPrev) * 100)     : 0;

      devLog.log(
        `📊 Completeness: ${totalAnswered}/${totalQuestions} (rough ${overallRoughScore}%` +
        ` | vs prev year ${overallNuancedScore}%)`
      );

      const hasPriorData = totalPrev > 0;

      return {
        groupScores,
        overallRoughScore,
        overallNuancedScore,
        hasPriorData,
        category: this.categorizeScore(hasPriorData ? overallNuancedScore : overallRoughScore),
        display: `${overallRoughScore}% / ${overallNuancedScore}%`,
      };
    } catch (error) {
      devLog.error('❌ Error calculating completeness:', error);
      return {
        groupScores: [],
        overallRoughScore: 0,
        overallNuancedScore: 0,
        hasPriorData: false,
        category: '0-20%',
        display: '0% / 0%',
      };
    }
  }

  // ─── Batch wrapper ────────────────────────────────────────────────────────

  static async calculateCompletenessForMultiple(
    orgUnitIds: string[],
    period: string,
    dataSetId: string,
    dataElements: DataSetElement[]
  ): Promise<CompletenessScores> {
    const scores: CompletenessScores = {};

    devLog.log(`📊 Calculating completeness for ${orgUnitIds.length} organization units`);

    for (let i = 0; i < orgUnitIds.length; i += this.BATCH_SIZE) {
      const batch = orgUnitIds.slice(i, i + this.BATCH_SIZE);
      const results = await Promise.all(
        batch.map(id =>
          this.calculateCompleteness(id, period, dataSetId, dataElements)
            .then(score => ({ id, score }))
        )
      );

      for (const { id, score } of results) {
        if (!scores[id]) scores[id] = {};
        scores[id][period] = score;
      }

      devLog.log(
        `✅ Processed batch ${Math.floor(i / this.BATCH_SIZE) + 1}` +
        ` of ${Math.ceil(orgUnitIds.length / this.BATCH_SIZE)}`
      );
    }

    return scores;
  }
}
