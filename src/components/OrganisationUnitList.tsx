import React, { useState, useEffect } from 'react';
import { Building2, Search, Loader2, CheckCircle, Minus, ExternalLink, Calendar, BarChart3, ArrowUp, ArrowDown, Clock, XCircle, BadgeCheck, CircleDot } from 'lucide-react';
import { DHIS2Api, FormProgress } from '../services/dhis2Api';
import { OrganisationUnit, DataSet, DatasetCompleteness, CompletenessScores, DataSetElement, CompletenessCategory } from '../types/dhis2';
import { CompletenessCalculator } from '../services/completenessCalculator';
import { devLog } from '../utils/dev';
import { COLUMN_VISIBILITY, REGION_OVERRIDES, REPORTING_CYCLE, IGNORE_UPDATES_BEFORE_OPENING_DATE, GenericColumnVisibility } from '../config/columns';
import { DatasetColumnConfig } from '../config/datasets';
import { isDevMode } from '../utils/dev';
import { UNGROUPED_GROUP_NAME } from '../config/completenessGroups';
import { getRuntimeWebBase } from '../utils/runtime';

interface OrganisationUnitListProps {
  dataSet: DataSet | null;
  genericColumns: GenericColumnVisibility;
  datasetColumns: DatasetColumnConfig;
  selectedPeriod: string;
  onPeriodChange: (period: string) => void;
}

interface RegionalSummary {
  region: string;
  expectedForms: number;
  mainFormsCompleted: number;
  nationalPoliciesCompleted: number;
  antimalarialPolicyCompleted: number;
}

export const OrganisationUnitList: React.FC<OrganisationUnitListProps> = ({ dataSet, genericColumns, datasetColumns, selectedPeriod, onPeriodChange }) => {
  const [organisationUnits, setOrganisationUnits] = useState<OrganisationUnit[]>([]);
  const [datasetCompleteness, setDatasetCompleteness] = useState<DatasetCompleteness>({});
  const [latestUpdatesMap, setLatestUpdatesMap] = useState<Map<string, string>>(new Map());
  const [subnationalDataMap, setSubnationalDataMap] = useState<Map<string, string>>(new Map());
  const [irEventCountMap, setIrEventCountMap] = useState<Map<string, number>>(new Map());
  const [formProgressMap, setFormProgressMap] = useState<Map<string, FormProgress>>(new Map());
  const [approvalMap, setApprovalMap] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortField, setSortField] = useState<'region' | 'country' | 'formStatus' | 'completeness' | 'latestUpdate' | 'subnational' | 'ir' | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [completenessScores, setCompletenessScores] = useState<CompletenessScores>({});
  const [dataElements, setDataElements] = useState<DataSetElement[]>([]);
  const [loadingScores, setLoadingScores] = useState(false);
  const [loadingScoreForUnit, setLoadingScoreForUnit] = useState<Set<string>>(new Set());
  const [actionLoadingForUnit, setActionLoadingForUnit] = useState<Set<string>>(new Set());
  const [showSectionCompleteness, setShowSectionCompleteness] = useState(false);

  const baseURL = getRuntimeWebBase();

  // Dataset IDs for the three completeness columns
  const DATASETS = {
    COMPLETENESS: 'CWuqJ3dtQC4',      // MAL - WMR Form
    NATIONAL_POLICIES: 'IXuqhJzEYP9',  // National Policies
    ANTIMALARIAL_POLICY: 'Cm6vhZilyPa' // Antimalarial drug policy
  };

  useEffect(() => {
    if (dataSet) {
      // Clear per-period data when period changes so they get reloaded
      setCompletenessScores({});
      setIrEventCountMap(new Map());
      setFormProgressMap(new Map());
      setApprovalMap(new Map());
      loadData();
    } else {
      setOrganisationUnits([]);
      setDatasetCompleteness({});
      setLatestUpdatesMap(new Map());
      setSubnationalDataMap(new Map());
      setIrEventCountMap(new Map());
      setFormProgressMap(new Map());
      setApprovalMap(new Map());
      setError('');
    }
  }, [dataSet, selectedPeriod]);

  // Load data elements when dataset is available
  useEffect(() => {
    if (dataSet) {
      loadDataElements();
    }
  }, [dataSet]);

  const loadData = async () => {
    if (!dataSet) return;

    try {
      setLoading(true);
      setError('');
      
      // Execute SQL views first
      devLog.log('Executing SQL views...');
      await DHIS2Api.initializeSQLViews();
      
      // Load initial data in parallel (excluding approval status)
      devLog.log('Loading initial data...');
      const [
        units,
        completenessData,
        latestUpdates,
        subnationalData
      ] = await Promise.all([
        DHIS2Api.getOrganisationUnitsForDataSet(dataSet.id),
        DHIS2Api.getMultipleDatasetCompleteness(selectedPeriod),
        DHIS2Api.getLatestUpdatesData(),
        DHIS2Api.getSubnationalData(selectedPeriod)
      ]);
      
      setOrganisationUnits(units);
      setDatasetCompleteness(completenessData);
      setLatestUpdatesMap(latestUpdates);
      setSubnationalDataMap(subnationalData);

      // Load IR counts, form progress (lightweight), and approval statuses in parallel
      devLog.log('Loading IR counts, form progress, and approval statuses...');
      const orgUnitIds = units.map(u => u.id);
      const [irCounts, progressMap, approvals] = await Promise.all([
        DHIS2Api.getIREventCounts(orgUnitIds, selectedPeriod),
        DHIS2Api.getFormProgressMap(orgUnitIds, selectedPeriod, dataSet.id),
        DHIS2Api.getApprovalStatuses(orgUnitIds, selectedPeriod),
      ]);
      setIrEventCountMap(irCounts);
      setFormProgressMap(progressMap);
      setApprovalMap(approvals);

      setLoading(false);
      
      devLog.log('All data loaded successfully');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data');
      setLoading(false);
    }
  };

  // Check if a specific dataset is complete for an organization unit
  const isDatasetComplete = (orgUnitId: string, datasetId: string): boolean => {
    return !!(datasetCompleteness[orgUnitId] && datasetCompleteness[orgUnitId][datasetId]);
  };

  // Get the completion date for a specific dataset
  const getCompletionDate = (orgUnitId: string, datasetId: string): string | null => {
    const record = datasetCompleteness[orgUnitId]?.[datasetId];
    return record ? record.date : null;
  };

  // Get latest update date for an organization unit.
  // Returns null when the date predates the reporting cycle opening date
  // (and IGNORE_UPDATES_BEFORE_OPENING_DATE is enabled).
  const getLatestUpdateDate = (orgUnitCode: string): string | null => {
    if (!orgUnitCode) return null;
    const rawDate = latestUpdatesMap.get(orgUnitCode) || null;
    if (!rawDate) return null;

    if (IGNORE_UPDATES_BEFORE_OPENING_DATE) {
      const cycle = REPORTING_CYCLE[selectedPeriod];
      if (cycle) {
        const openingDate = new Date(cycle.openingDate);
        const updateDate = new Date(rawDate);
        if (updateDate < openingDate) return null;
      }
    }

    return rawDate;
  };

  // Format date for display
  const formatDate = (dateString: string | null): string => {
    if (!dateString) return '-';
    try {
      const date = new Date(dateString);
      
      // Validate date is reasonable (not too far in future or past)
      const currentDate = new Date();
      const currentYear = currentDate.getFullYear();
      const dateYear = date.getFullYear();
      
      // Filter out dates that are more than 1 year in the future or before 2000
      if (dateYear > currentYear + 1 || dateYear < 2000) {
        devLog.warn(`Invalid date detected: ${dateString} (year: ${dateYear})`);
        return '-'; // Return dash for invalid dates
      }
      
      // Check if date is invalid (NaN)
      if (isNaN(date.getTime())) {
        devLog.warn(`Invalid date format: ${dateString}`);
        return '-';
      }
      
      return date.toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric' 
      });
    } catch (error) {
      devLog.warn(`Error formatting date: ${dateString}`, error);
      return '-'; // Return dash instead of original string for errors
    }
  };

  // Format the time portion of a datetime string (24-hour HH:mm).
  // Returns null when the source string does not contain a time component
  // — avoids showing a misleading "00:00" for date-only values.
  const formatTime = (dateString: string | null): string | null => {
    if (!dateString) return null;
    if (!/[T\s]\d{2}:\d{2}/.test(dateString)) return null;
    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) return null;
      return date.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    } catch {
      return null;
    }
  };

  // Load data elements when dataset is available
  const loadDataElements = async () => {
    if (!dataSet) return;
    
    try {
      devLog.log('Loading data elements...');
      const elements = await DHIS2Api.getDataSetElements(dataSet.id);
      setDataElements(elements);
      devLog.log('Loaded', elements.length, 'data elements');
    } catch (error) {
      devLog.error('Error loading data elements:', error);
    }
  };

  // Calculate completeness scores for all organization units
  const calculateScores = async () => {
    if (!dataSet || dataElements.length === 0) return;
    
    try {
      setLoadingScores(true);
      const orgUnitIds = organisationUnits.map(ou => ou.id);
      const scores = await CompletenessCalculator.calculateCompletenessForMultiple(
        orgUnitIds,
        selectedPeriod,
        dataSet.id,
        dataElements
      );
      setCompletenessScores(scores);
    } catch (error) {
      devLog.error('Error calculating scores:', error);
    } finally {
      setLoadingScores(false);
    }
  };

  // Calculate completeness score for a single organization unit
  const calculateScoreForUnit = async (orgUnitId: string) => {
    if (!dataSet || dataElements.length === 0) return;
    setLoadingScoreForUnit(prev => new Set(prev).add(orgUnitId));
    try {
      const score = await CompletenessCalculator.calculateCompleteness(
        orgUnitId,
        selectedPeriod,
        dataSet.id,
        dataElements
      );
      setCompletenessScores(prev => ({
        ...prev,
        [orgUnitId]: { ...prev[orgUnitId], [selectedPeriod]: score }
      }));
    } catch (error) {
      devLog.error('Error calculating score for unit:', orgUnitId, error);
    } finally {
      setLoadingScoreForUnit(prev => {
        const next = new Set(prev);
        next.delete(orgUnitId);
        return next;
      });
    }
  };

  type FormStatus = 'approved' | 'complete' | 'in-progress' | 'started' | 'not-started' | 'unknown';

  // Numeric rank used for sorting (higher = further along)
  const formStatusRank: Record<FormStatus, number> = {
    'approved':     5,
    'complete':     4,
    'in-progress':  3,
    'started':      2,
    'not-started':  1,
    'unknown':      0,
  };

  const getFormStatus = (orgUnitId: string): FormStatus => {
    // Approved — DHIS2 workflow approved state
    const approvalState = approvalMap.get(orgUnitId);
    if (approvalState === 'APPROVED_HERE' || approvalState === 'APPROVED_ABOVE') return 'approved';

    // Complete — formal DHIS2 completion flag
    if (isDatasetComplete(orgUnitId, DATASETS.COMPLETENESS)) return 'complete';

    // In Progress / Not Started — use full completeness score if available.
    // Contact-Information elements are excluded: filling them in alone does
    // not constitute real data entry.
    const score = getCompletenessScore(orgUnitId, selectedPeriod);
    if (score) {
      const relevant = score.groupScores.filter(gs => gs.groupName !== 'Contact Information');
      return relevant.some(gs => gs.currentAnswered > 0) ? 'in-progress' : 'not-started';
    }

    // Fall back to lightweight progress check.
    // Contact-Information elements never promote a row out of Not Started —
    // only real (non-contact) data values do.
    //   'has-data'     → at least one non-contact value exists → In Progress
    //   'contact-only' → only contact-info filled              → Not Started
    //   'none'         → nothing entered                       → Not Started
    if (!formProgressMap.has(orgUnitId)) return 'unknown';
    return formProgressMap.get(orgUnitId) === 'has-data'
      ? 'in-progress'
      : 'not-started';
  };

  // Refresh the lightweight progress and approval state for a single org unit
  // after an un-complete or un-approve action.
  const refreshRowStatus = async (orgUnitId: string) => {
    if (!dataSet) return;
    const [progress, approvalStates] = await Promise.all([
      DHIS2Api.getFormProgress(orgUnitId, selectedPeriod, dataSet.id),
      DHIS2Api.getApprovalStatuses([orgUnitId], selectedPeriod),
    ]);
    setFormProgressMap(prev => {
      const next = new Map(prev);
      next.set(orgUnitId, progress);
      return next;
    });
    setApprovalMap(prev => {
      const next = new Map(prev);
      const state = approvalStates.get(orgUnitId) ?? '';
      next.set(orgUnitId, state);
      return next;
    });
    // Also remove the cached completion registration so the "complete" check refreshes.
    setDatasetCompleteness(prev => {
      if (!prev[orgUnitId]) return prev;
      const next = { ...prev };
      const unitEntry = { ...next[orgUnitId] };
      delete unitEntry[DATASETS.COMPLETENESS];
      next[orgUnitId] = unitEntry;
      return next;
    });
  };

  // Mark a completed dataset as incomplete (removes the completion registration)
  const handleUncomplete = async (orgUnitId: string) => {
    if (!dataSet) return;
    setActionLoadingForUnit(prev => new Set(prev).add(orgUnitId));
    try {
      await DHIS2Api.uncompleteDataSet(orgUnitId, selectedPeriod, dataSet.id);
      await refreshRowStatus(orgUnitId);
    } catch (err) {
      devLog.error('Failed to un-complete dataset:', err);
    } finally {
      setActionLoadingForUnit(prev => { const s = new Set(prev); s.delete(orgUnitId); return s; });
    }
  };

  // Remove the approval for an approved dataset
  const handleUnapprove = async (orgUnitId: string) => {
    setActionLoadingForUnit(prev => new Set(prev).add(orgUnitId));
    try {
      await DHIS2Api.unapproveDataSet(orgUnitId, selectedPeriod);
      await refreshRowStatus(orgUnitId);
    } catch (err) {
      devLog.error('Failed to unapprove dataset:', err);
    } finally {
      setActionLoadingForUnit(prev => { const s = new Set(prev); s.delete(orgUnitId); return s; });
    }
  };

  // Get completeness score for display
  const getCompletenessScore = (orgUnitId: string, period: string) => {
    return completenessScores[orgUnitId]?.[period] || null;
  };

  // Get color for category
  const getCategoryColor = (category: CompletenessCategory): string => {
    switch (category) {
      case '0-20%':
        return 'bg-red-100 text-red-800 border-red-300';
      case '20-40%':
        return 'bg-orange-100 text-orange-800 border-orange-300';
      case '40-60%':
        return 'bg-yellow-100 text-yellow-800 border-yellow-300';
      case '60-80%':
        return 'bg-blue-100 text-blue-800 border-blue-300';
      case '80-100%':
        return 'bg-green-100 text-green-800 border-green-300';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-300';
    }
  };

  // Load recent changes for all organization units
  const loadRecentChanges = async () => {
    if (!dataSet || organisationUnits.length === 0) return;

    try {
      setLoadingChanges(true);
      const orgUnitIds = organisationUnits.map(ou => ou.id);
      const changes = await DHIS2Api.getRecentChanges(
        orgUnitIds,
        selectedPeriod,
        dataSet.id,
        changePeriodDays
      );
      setFormChanges(changes);
      devLog.log('Loaded recent changes for', Object.keys(changes).length, 'org units');
    } catch (error) {
      devLog.error('Error loading recent changes:', error);
    } finally {
      setLoadingChanges(false);
    }
  };

  // Get form changes for display
  const getFormChanges = (orgUnitId: string) => {
    return formChanges[orgUnitId] || null;
  };

  // Format change display
  const formatChangeDisplay = (changes: { additions: number; deletions: number; modifications: number; modificationLevel: string; percentageChange: number } | null) => {
    if (!changes) return null;

    const parts: string[] = [];
    
    // Additions (positive)
    if (changes.additions > 0) {
      parts.push(`+${changes.additions}`);
    }
    
    // Deletions (negative)
    if (changes.deletions > 0) {
      parts.push(`-${changes.deletions}`);
    }
    
    // Modifications
    if (changes.modifications > 0) {
      let modIndicator = '';
      if (changes.modificationLevel === 'high') {
        modIndicator = '***';
      } else if (changes.modificationLevel === 'medium') {
        modIndicator = '2**';
      } else if (changes.modificationLevel === 'low') {
        modIndicator = '1*';
      }
      if (modIndicator) {
        parts.push(modIndicator);
      }
    }

    // Percentage change
    const pctChange = changes.percentageChange;
    const pctDisplay = pctChange > 0 ? `+${pctChange}%` : `${pctChange}%`;

    return {
      display: parts.length > 0 ? parts.join(' ') : '-',
      percentageChange: pctDisplay,
      hasChanges: changes.additions > 0 || changes.deletions > 0 || changes.modifications > 0
    };
  };

  const getSubnationalLink = (orgUnitId: string, orgUnitCode: string): string | null => {
    if (!orgUnitCode || !subnationalDataMap.has(orgUnitCode)) {
      return null;
    }
    try {
      // Build the absolute endpoint string first so the DHIS2 context path
      // (e.g. "/dhis2") is preserved. Passing "/dataValues/files" as the
      // relative arg to `new URL(..., base)` would replace the base path.
      // searchParams still percent-encodes every dynamic value, preventing
      // query-string injection. A non-http(s) base will throw and return null.
      const trimmedBase = baseURL.replace(/\/+$/, '');
      const url = new URL(`${trimmedBase}/api/dataValues/files`);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
      url.searchParams.set('de', 'c9p5aky1SCy');
      url.searchParams.set('co', 'Xr12mI7VPn3');
      url.searchParams.set('ou', orgUnitId);
      url.searchParams.set('pe', selectedPeriod);
      url.searchParams.set('ds', 'Cm6vhZilyPa');
      return url.href;
    } catch {
      return null;
    }
  };

  // Define region order priority
  const regionOrder = ['AFR', 'EMR', 'AMR', 'SEAR', 'WPR'];

  const getRegionPriority = (regionName: string): number => {
    const index = regionOrder.findIndex(region => regionName.includes(region));
    return index === -1 ? 999 : index;
  };

  /**
   * Returns the display region name for an org unit, applying any override
   * from REGION_OVERRIDES before falling back to the DHIS2 parent name.
   */
  const getRegionName = (unit: OrganisationUnit): string => {
    if (unit.code && REGION_OVERRIDES[unit.code]) {
      return REGION_OVERRIDES[unit.code];
    }
    return unit.parent?.shortName || unit.parent?.displayName || unit.parent?.name || 'Unknown Region';
  };

  const handleSort = (field: 'region' | 'country' | 'formStatus' | 'completeness' | 'latestUpdate' | 'subnational' | 'ir') => {
    if (sortField === field) {
      // Toggle direction if clicking the same field
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      // Set new field and default to ascending
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const sortedUnits = [...organisationUnits].sort((a, b) => {
    // If no sort field is selected, use default sorting (by region priority then country)
    if (!sortField) {
      const priorityA = getRegionPriority(getRegionName(a));
      const priorityB = getRegionPriority(getRegionName(b));
      
      if (priorityA !== priorityB) {
        return priorityA - priorityB;
      }
      
      const countryA = (a.shortName || a.displayName).toLowerCase();
      const countryB = (b.shortName || b.displayName).toLowerCase();
      
      return countryA.localeCompare(countryB);
    }

    // Sort by selected field
    if (sortField === 'region') {
      const priorityA = getRegionPriority(getRegionName(a));
      const priorityB = getRegionPriority(getRegionName(b));
      
      if (priorityA !== priorityB) {
        return sortDirection === 'asc' ? priorityA - priorityB : priorityB - priorityA;
      }
      
      // If same region, sort countries alphabetically within the region
      const countryA = (a.shortName || a.displayName).toLowerCase();
      const countryB = (b.shortName || b.displayName).toLowerCase();
      return countryA.localeCompare(countryB);
    } else if (sortField === 'country') {
      const countryA = (a.shortName || a.displayName).toLowerCase();
      const countryB = (b.shortName || b.displayName).toLowerCase();
      const comparison = countryA.localeCompare(countryB);
      return sortDirection === 'asc' ? comparison : -comparison;

    } else if (sortField === 'formStatus') {
      const rankA = formStatusRank[getFormStatus(a.id)];
      const rankB = formStatusRank[getFormStatus(b.id)];
      return sortDirection === 'asc' ? rankA - rankB : rankB - rankA;

    } else if (sortField === 'completeness') {
      const scoreA = completenessScores[a.id]?.[selectedPeriod]?.overallRoughScore ?? -1;
      const scoreB = completenessScores[b.id]?.[selectedPeriod]?.overallRoughScore ?? -1;
      // nulls (-1) always go last regardless of direction
      if (scoreA === -1 && scoreB === -1) return 0;
      if (scoreA === -1) return 1;
      if (scoreB === -1) return -1;
      return sortDirection === 'asc' ? scoreA - scoreB : scoreB - scoreA;

    } else if (sortField === 'latestUpdate') {
      const rawA = a.code ? latestUpdatesMap.get(a.code) : undefined;
      const rawB = b.code ? latestUpdatesMap.get(b.code) : undefined;
      const dateA = rawA ? new Date(rawA).getTime() : -1;
      const dateB = rawB ? new Date(rawB).getTime() : -1;
      if (dateA === -1 && dateB === -1) return 0;
      if (dateA === -1) return 1;
      if (dateB === -1) return -1;
      return sortDirection === 'asc' ? dateA - dateB : dateB - dateA;

    } else if (sortField === 'subnational') {
      const hasA = a.code ? subnationalDataMap.has(a.code) : false;
      const hasB = b.code ? subnationalDataMap.has(b.code) : false;
      if (hasA === hasB) return 0;
      // asc: with data first; desc: without data first
      return sortDirection === 'asc'
        ? (hasA ? -1 : 1)
        : (hasA ? 1 : -1);

    } else if (sortField === 'ir') {
      const countA = irEventCountMap.get(a.id) ?? 0;
      const countB = irEventCountMap.get(b.id) ?? 0;
      // zeros always go last regardless of direction
      if (countA === 0 && countB === 0) return 0;
      if (countA === 0) return 1;
      if (countB === 0) return -1;
      return sortDirection === 'asc' ? countA - countB : countB - countA;
    }

    return 0;
  });

  const filteredUnits = sortedUnits.filter(unit => {
    const searchLower = searchTerm.toLowerCase();
    const matchesSearch = 
      (unit.shortName && unit.shortName.toLowerCase().includes(searchLower)) ||
      unit.displayName.toLowerCase().includes(searchLower) ||
      (unit.code && unit.code.toLowerCase().includes(searchLower)) ||
      getRegionName(unit).toLowerCase().includes(searchLower);
    
    return matchesSearch;
  });

  // Calculate regional summary statistics
  const calculateRegionalSummary = (): { regionalData: RegionalSummary[]; globalTotals: RegionalSummary } => {
    const regionMap = new Map<string, RegionalSummary>();
    
    // Initialize global totals
    const globalTotals: RegionalSummary = {
      region: 'Total',
      expectedForms: 0,
      mainFormsCompleted: 0,
      nationalPoliciesCompleted: 0,
      antimalarialPolicyCompleted: 0
    };

    organisationUnits.forEach(unit => {
      const regionName = getRegionName(unit);
      
      // Initialize region if not exists
      if (!regionMap.has(regionName)) {
        regionMap.set(regionName, {
          region: regionName,
          expectedForms: 0,
          mainFormsCompleted: 0,
          nationalPoliciesCompleted: 0,
          antimalarialPolicyCompleted: 0
        });
      }
      
      const regionData = regionMap.get(regionName)!;
      
      // Count expected forms (total units in region)
      regionData.expectedForms++;
      globalTotals.expectedForms++;
      
      // Count main forms completed
      if (isDatasetComplete(unit.id, DATASETS.COMPLETENESS)) {
        regionData.mainFormsCompleted++;
        globalTotals.mainFormsCompleted++;
      }
      
      // Count national policies completed
      if (isDatasetComplete(unit.id, DATASETS.NATIONAL_POLICIES)) {
        regionData.nationalPoliciesCompleted++;
        globalTotals.nationalPoliciesCompleted++;
      }
      
      // Count antimalarial policy completed
      if (isDatasetComplete(unit.id, DATASETS.ANTIMALARIAL_POLICY)) {
        regionData.antimalarialPolicyCompleted++;
        globalTotals.antimalarialPolicyCompleted++;
      }
    });

    // Sort regions by priority
    const regionalData = Array.from(regionMap.values()).sort((a, b) => {
      const priorityA = getRegionPriority(a.region);
      const priorityB = getRegionPriority(b.region);
      return priorityA - priorityB;
    });

    return { regionalData, globalTotals };
  };

  const { regionalData, globalTotals } = calculateRegionalSummary();

  // Calculate statistics
  const totalUnits = organisationUnits.length;
  const completenessCount = organisationUnits.filter(unit => isDatasetComplete(unit.id, DATASETS.COMPLETENESS)).length;
  const nationalPoliciesCount = organisationUnits.filter(unit => isDatasetComplete(unit.id, DATASETS.NATIONAL_POLICIES)).length;
  const antimalarialPolicyCount = organisationUnits.filter(unit => isDatasetComplete(unit.id, DATASETS.ANTIMALARIAL_POLICY)).length;
  const latestUpdateCount = organisationUnits.filter(unit => unit.code && getLatestUpdateDate(unit.code) !== null).length;
  const subnationalCount = organisationUnits.filter(unit => unit.code && subnationalDataMap.has(unit.code)).length;
  const irNextPeriod = (parseInt(selectedPeriod) + 1).toString();
  const irTotalCount = organisationUnits.reduce((sum, unit) => sum + (irEventCountMap.get(unit.id) || 0), 0);
  const irCountriesWithEntries = organisationUnits.filter(unit => (irEventCountMap.get(unit.id) || 0) > 0).length;

  if (!dataSet) {
    return (
      <div className="bg-white rounded-xl shadow-lg border border-gray-200 p-12 text-center">
        <Building2 className="w-16 h-16 text-gray-300 mx-auto mb-6" />
        <h3 className="text-xl font-semibold text-gray-900 mb-3">Loading Dataset</h3>
        <p className="text-gray-600 max-w-md mx-auto">
          Please wait while we load the MAL - WMR Form dataset and its organization units.
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="bg-white rounded-xl shadow-lg border border-gray-200 p-12 text-center">
        <Loader2 className="w-12 h-12 animate-spin text-blue-500 mx-auto mb-6" />
        <h3 className="text-lg font-semibold text-gray-900 mb-2">Loading Organization Units</h3>
        <p className="text-gray-600">Fetching organization units and all related data...</p>
        <div className="mt-4 space-y-2 text-sm text-gray-500">
          <p>• Executing SQL views</p>
          <p>• Loading multiple dataset completeness</p>
          <p>• Loading latest updates with dates</p>
          <p>• Loading subnational data</p>
          <p>• Loading IR discriminating concentration entries</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white rounded-xl shadow-lg border border-red-200 p-8">
        <div className="text-center">
          <Building2 className="w-12 h-12 text-red-400 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-red-900 mb-2">Error Loading Data</h3>
          <p className="text-red-600 mb-4">{error}</p>
          <button
            onClick={loadData}
            className="inline-flex items-center px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 transition-colors"
          >
            <Building2 className="w-4 h-4 mr-2" />
            Retry Loading
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Main Organization Units Table */}
      <div className="bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-50 to-indigo-50 p-6 border-b border-gray-200">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center space-x-2 flex-wrap">
              <span className="px-3 py-1.5 bg-blue-100 text-blue-800 rounded-full text-sm font-semibold border border-blue-200">
                {filteredUnits.length} {filteredUnits.length !== 1 ? 'Countries' : 'Country'}
              </span>
              {genericColumns.showFormStatus && (
                <span className="px-3 py-1.5 bg-emerald-100 text-emerald-800 rounded-full text-sm font-semibold border border-emerald-200">
                  {completenessCount} form{completenessCount !== 1 ? 's' : ''} complete
                </span>
              )}
              {COLUMN_VISIBILITY.showNationalPolicies && (
                <span className="px-3 py-1.5 bg-purple-100 text-purple-800 rounded-full text-sm font-semibold border border-purple-200">
                  {nationalPoliciesCount} policies
                </span>
              )}
              {COLUMN_VISIBILITY.showAntimalarialPolicy && (
                <span className="px-3 py-1.5 bg-orange-100 text-orange-800 rounded-full text-sm font-semibold border border-orange-200">
                  {antimalarialPolicyCount} antimalarial
                </span>
              )}
              {genericColumns.showLatestUpdate && (
                <span className="px-3 py-1.5 bg-amber-100 text-amber-800 rounded-full text-sm font-semibold border border-amber-200">
                  {latestUpdateCount} updates
                </span>
              )}
              {datasetColumns.showSubnationalData && (
                <span className="px-3 py-1.5 bg-cyan-100 text-cyan-800 rounded-full text-sm font-semibold border border-cyan-200">
                  {subnationalCount} subnational
                </span>
              )}
              {datasetColumns.showIRDiscriminating && (
                <span className="px-3 py-1.5 bg-violet-100 text-violet-800 rounded-full text-sm font-semibold border border-violet-200">
                  {irTotalCount} IR ({irNextPeriod})
                </span>
              )}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2 flex-wrap mb-4">
            {dataElements.length > 0 && (
              <button
                onClick={calculateScores}
                disabled={loadingScores}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed text-sm font-medium"
              >
                {loadingScores ? 'Calculating Scores...' : 'Calculate Completeness Scores'}
              </button>
            )}
            <button
              onClick={() => setShowSectionCompleteness(v => !v)}
              className="px-4 py-2 bg-white text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50 text-sm font-medium transition-colors"
            >
              {showSectionCompleteness ? 'Hide Section Completeness' : 'Section Completeness'}
            </button>
          </div>

          {/* Search */}
          {organisationUnits.length > 0 && (
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
              <input
                type="text"
                placeholder="Search countries, ISO3 codes, or regions..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
              />
            </div>
          )}
        </div>

        {/* Content */}
        <div className="overflow-hidden">
          {organisationUnits.length === 0 ? (
            <div className="text-center py-12 px-6">
              <Building2 className="w-16 h-16 text-gray-300 mx-auto mb-6" />
              <h3 className="text-xl font-semibold text-gray-900 mb-3">No Organization Units</h3>
              <p className="text-gray-600 max-w-md mx-auto">
                This dataset doesn't have any associated organization units, or they couldn't be loaded.
              </p>
            </div>
          ) : filteredUnits.length === 0 ? (
            <div className="text-center py-12 px-6">
              <Search className="w-16 h-16 text-gray-300 mx-auto mb-6" />
              <h3 className="text-xl font-semibold text-gray-900 mb-3">No Results Found</h3>
              <p className="text-gray-600 max-w-md mx-auto">
                No countries match your search criteria. Try adjusting your search term.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    {genericColumns.showRegion && (
                      <th
                        className="px-6 py-4 text-left text-sm font-semibold text-gray-900 uppercase tracking-wider cursor-pointer hover:bg-gray-100 transition-colors"
                        onClick={() => handleSort('region')}
                      >
                        <div className="flex items-center space-x-1">
                          <span>Region</span>
                          {sortField === 'region' && (
                            sortDirection === 'asc' ? (
                              <ArrowUp className="w-4 h-4 text-blue-600" />
                            ) : (
                              <ArrowDown className="w-4 h-4 text-blue-600" />
                            )
                          )}
                        </div>
                      </th>
                    )}
                    {genericColumns.showCountry && (
                      <th
                        className="px-6 py-4 text-left text-sm font-semibold text-gray-900 uppercase tracking-wider cursor-pointer hover:bg-gray-100 transition-colors"
                        onClick={() => handleSort('country')}
                      >
                        <div className="flex items-center space-x-1">
                          <span>Country</span>
                          {sortField === 'country' && (
                            sortDirection === 'asc' ? (
                              <ArrowUp className="w-4 h-4 text-blue-600" />
                            ) : (
                              <ArrowDown className="w-4 h-4 text-blue-600" />
                            )
                          )}
                        </div>
                      </th>
                    )}
                    {genericColumns.showISO3 && (
                      <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900 uppercase tracking-wider">
                        ISO3
                      </th>
                    )}
                    {genericColumns.showFormStatus && (
                      <th
                        className="px-6 py-4 text-left text-sm font-semibold text-gray-900 uppercase tracking-wider cursor-pointer hover:bg-gray-100 transition-colors"
                        onClick={() => handleSort('formStatus')}
                      >
                        <div className="flex items-center space-x-1">
                          <span>Form Status</span>
                          {sortField === 'formStatus' && (
                            sortDirection === 'asc'
                              ? <ArrowUp className="w-4 h-4 text-blue-600" />
                              : <ArrowDown className="w-4 h-4 text-blue-600" />
                          )}
                        </div>
                      </th>
                    )}
                    {genericColumns.showCompleteness && (
                      <th
                        className="px-6 py-4 text-left text-sm font-semibold text-gray-900 uppercase tracking-wider cursor-pointer hover:bg-gray-100 transition-colors"
                        onClick={() => handleSort('completeness')}
                      >
                        <div className="flex items-center space-x-1">
                          <span>Completeness Score</span>
                          {sortField === 'completeness' && (
                            sortDirection === 'asc'
                              ? <ArrowUp className="w-4 h-4 text-blue-600" />
                              : <ArrowDown className="w-4 h-4 text-blue-600" />
                          )}
                        </div>
                      </th>
                    )}
                    {COLUMN_VISIBILITY.showNationalPolicies && (
                      <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900 uppercase tracking-wider">
                        National Policies
                      </th>
                    )}
                    {COLUMN_VISIBILITY.showAntimalarialPolicy && (
                      <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900 uppercase tracking-wider">
                        Antimalarial Policy
                      </th>
                    )}
                    {genericColumns.showLatestUpdate && (
                      <th
                        className="px-6 py-4 text-left text-sm font-semibold text-gray-900 uppercase tracking-wider cursor-pointer hover:bg-gray-100 transition-colors"
                        onClick={() => handleSort('latestUpdate')}
                      >
                        <div className="flex items-center space-x-1">
                          <span>Latest Update</span>
                          {sortField === 'latestUpdate' && (
                            sortDirection === 'asc'
                              ? <ArrowUp className="w-4 h-4 text-blue-600" />
                              : <ArrowDown className="w-4 h-4 text-blue-600" />
                          )}
                        </div>
                      </th>
                    )}
                    {datasetColumns.showSubnationalData && (
                      <th
                        className="px-6 py-4 text-left text-sm font-semibold text-gray-900 uppercase tracking-wider cursor-pointer hover:bg-gray-100 transition-colors"
                        onClick={() => handleSort('subnational')}
                      >
                        <div className="flex items-center space-x-1">
                          <span>Subnational Data</span>
                          {sortField === 'subnational' && (
                            sortDirection === 'asc'
                              ? <ArrowUp className="w-4 h-4 text-blue-600" />
                              : <ArrowDown className="w-4 h-4 text-blue-600" />
                          )}
                        </div>
                      </th>
                    )}
                    {datasetColumns.showIRDiscriminating && (
                      <th
                        className="px-6 py-4 text-left text-sm font-semibold text-gray-900 uppercase tracking-wider cursor-pointer hover:bg-gray-100 transition-colors"
                        onClick={() => handleSort('ir')}
                      >
                        <div className="flex items-center space-x-1">
                          <div>
                            <div>IR Discriminating Concentration</div>
                            <div className="text-xs font-normal text-gray-500 normal-case tracking-normal">entries in {irNextPeriod}</div>
                          </div>
                          {sortField === 'ir' && (
                            sortDirection === 'asc'
                              ? <ArrowUp className="w-4 h-4 text-blue-600 flex-shrink-0" />
                              : <ArrowDown className="w-4 h-4 text-blue-600 flex-shrink-0" />
                          )}
                        </div>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {filteredUnits.map((unit, index) => {
                    const subnationalLink = getSubnationalLink(unit.id, unit.code || '');
                    const latestUpdateDate = getLatestUpdateDate(unit.code || '');
                    
                    return (
                      <tr
                        key={unit.id}
                        className={`hover:bg-gray-50 transition-colors ${index % 2 === 0 ? 'bg-white' : 'bg-gray-25'}`}
                      >
                        {genericColumns.showRegion && (
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm text-gray-600">
                              {getRegionName(unit) !== 'Unknown Region' ? (
                                getRegionName(unit)
                              ) : (
                                <span className="text-gray-400 italic">No region</span>
                              )}
                            </div>
                          </td>
                        )}
                        {genericColumns.showCountry && (
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm font-medium text-gray-900">
                              {unit.shortName || unit.displayName}
                            </div>
                          </td>
                        )}
                        {genericColumns.showISO3 && (
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm text-gray-600">
                              {unit.code ? (
                                <span className="font-mono bg-gray-100 px-2 py-1 rounded text-xs font-medium">
                                  {unit.code}
                                </span>
                              ) : (
                                <span className="text-gray-400 italic">No ISO3</span>
                              )}
                            </div>
                          </td>
                        )}
                        {genericColumns.showFormStatus && (
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center justify-between gap-2">
                              {(() => {
                                const status = getFormStatus(unit.id);
                                const isActioning = actionLoadingForUnit.has(unit.id);
                                if (isActioning) return (
                                  <div className="flex items-center space-x-2">
                                    <div className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
                                    <span className="text-xs text-gray-500">Updating…</span>
                                  </div>
                                );
                                if (status === 'approved') return (
                                  <div className="flex items-center justify-between w-full gap-2">
                                    <div className="flex items-center space-x-2">
                                      <BadgeCheck className="w-4 h-4 text-indigo-500" />
                                      <div className="text-sm">
                                        <span className="font-medium text-indigo-700">Approved</span>
                                        <div className="text-xs text-gray-500">
                                          {formatDate(getCompletionDate(unit.id, DATASETS.COMPLETENESS))}
                                        </div>
                                      </div>
                                    </div>
                                    <button
                                      onClick={() => handleUnapprove(unit.id)}
                                      title="Remove approval"
                                      className="text-xs text-indigo-400 hover:text-indigo-700 hover:bg-indigo-50 px-1.5 py-0.5 rounded transition-colors whitespace-nowrap"
                                    >
                                      Unapprove
                                    </button>
                                  </div>
                                );
                                if (status === 'complete') return (
                                  <div className="flex items-center justify-between w-full gap-2">
                                    <div className="flex items-center space-x-2">
                                      <CheckCircle className="w-4 h-4 text-emerald-500" />
                                      <div className="text-sm">
                                        <span className="font-medium text-emerald-700">Complete</span>
                                        <div className="text-xs text-gray-500">
                                          {formatDate(getCompletionDate(unit.id, DATASETS.COMPLETENESS))}
                                        </div>
                                      </div>
                                    </div>
                                    <button
                                      onClick={() => handleUncomplete(unit.id)}
                                      title="Mark as incomplete"
                                      className="text-xs text-emerald-400 hover:text-emerald-700 hover:bg-emerald-50 px-1.5 py-0.5 rounded transition-colors whitespace-nowrap"
                                    >
                                      Incomplete
                                    </button>
                                  </div>
                                );
                                if (status === 'in-progress') return (
                                  <div className="flex items-center space-x-2">
                                    <Clock className="w-4 h-4 text-amber-500" />
                                    <span className="text-sm font-medium text-amber-600">In Progress</span>
                                  </div>
                                );
                                if (status === 'started') return (
                                  <div className="flex items-center space-x-2">
                                    <CircleDot className="w-4 h-4 text-blue-400" />
                                    <span className="text-sm font-medium text-blue-500">Started</span>
                                  </div>
                                );
                                if (status === 'not-started') return (
                                  <div className="flex items-center space-x-2">
                                    <XCircle className="w-4 h-4 text-red-400" />
                                    <span className="text-sm font-medium text-red-500">Not Started</span>
                                  </div>
                                );
                                // unknown — progress map not yet loaded
                                return <Minus className="w-4 h-4 text-gray-400" />;
                              })()}
                            </div>
                          </td>
                        )}
                        {genericColumns.showCompleteness && (
                        <td className="px-6 py-4 whitespace-nowrap">
                          {(() => {
                            const score = getCompletenessScore(unit.id, selectedPeriod);
                            if (!score) {
                              return (
                                <div className="flex items-center space-x-2">
                                  <span className="text-sm text-gray-400">-</span>
                                  {dataElements.length > 0 && (
                                    <button
                                      onClick={() => calculateScoreForUnit(unit.id)}
                                      disabled={loadingScoreForUnit.has(unit.id)}
                                      className="text-xs text-blue-600 hover:text-blue-800 disabled:text-gray-400"
                                    >
                                      {loadingScoreForUnit.has(unit.id) ? 'Calculating...' : 'Calculate'}
                                    </button>
                                  )}
                                </div>
                              );
                            }
                            
                            const [roughPct, nuancedPct] = score.display.split(' / ');

                            return (
                              <div className="flex flex-col items-start space-y-1">
                                {/* Overall summary row */}
                                <div className="flex items-center space-x-2">
                                  <span className="text-sm font-medium text-blue-600" title="Rough score: answered / total questions">
                                    {roughPct}
                                  </span>
                                  <span className="text-gray-400">|</span>
                                  <span className="text-sm font-medium text-green-600" title="Nuanced score: answered this year / answered last year">
                                    {nuancedPct}
                                  </span>
                                </div>
                                {score.hasPriorData ? (
                                  <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${getCategoryColor(score.category)}`}>
                                    {score.category}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border bg-gray-50 text-gray-400 border-gray-200" title="No prior-year data available for comparison">
                                    no prior data
                                  </span>
                                )}
                                {/* Per-group breakdown — shown only when toggled */}
                                {showSectionCompleteness && (
                                  <div className="mt-1 space-y-0.5 w-full">
                                    {score.groupScores.filter(gs => isDevMode() || gs.groupName !== UNGROUPED_GROUP_NAME).map(gs => (
                                      <div key={gs.groupName} className="flex items-center gap-2 text-xs text-gray-500">
                                        <span className="w-36 truncate font-medium" title={gs.groupName}>
                                          {gs.groupName}
                                        </span>
                                        <span className="text-blue-600" title={`${gs.currentAnswered} / ${gs.totalQuestions} fields answered`}>
                                          {gs.roughScore}%
                                        </span>
                                        {gs.hasPriorData ? (
                                          <span
                                            className={gs.nuancedScore >= 100 ? 'text-green-600' : gs.nuancedScore >= 80 ? 'text-yellow-600' : 'text-red-500'}
                                            title={`${gs.currentAnswered} answered vs ${gs.prevYearAnswered} last year`}
                                          >
                                            ↔ {gs.nuancedScore}%
                                          </span>
                                        ) : (
                                          <span className="text-gray-300" title="No prior-year data for this group">
                                            no prior
                                          </span>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        )}
                        {COLUMN_VISIBILITY.showNationalPolicies && (
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              {isDatasetComplete(unit.id, DATASETS.NATIONAL_POLICIES) ? (
                                <div className="flex items-center space-x-2">
                                  <CheckCircle className="w-4 h-4 text-purple-500" />
                                  <div className="text-sm">
                                    <span className="font-medium text-purple-700">Complete</span>
                                    <div className="text-xs text-gray-500">
                                      {formatDate(getCompletionDate(unit.id, DATASETS.NATIONAL_POLICIES))}
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <Minus className="w-4 h-4 text-gray-400" />
                              )}
                            </div>
                          </td>
                        )}
                        {COLUMN_VISIBILITY.showAntimalarialPolicy && (
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              {isDatasetComplete(unit.id, DATASETS.ANTIMALARIAL_POLICY) ? (
                                <div className="flex items-center space-x-2">
                                  <CheckCircle className="w-4 h-4 text-orange-500" />
                                  <div className="text-sm">
                                    <span className="font-medium text-orange-700">Complete</span>
                                    <div className="text-xs text-gray-500">
                                      {formatDate(getCompletionDate(unit.id, DATASETS.ANTIMALARIAL_POLICY))}
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <Minus className="w-4 h-4 text-gray-400" />
                              )}
                            </div>
                          </td>
                        )}
                        {genericColumns.showLatestUpdate && (
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              {latestUpdateDate ? (
                                <div className="flex items-start space-x-2">
                                  <Calendar className="w-4 h-4 text-blue-500 mt-0.5" />
                                  <div className="text-sm leading-tight">
                                    <div className="text-xs text-gray-500">
                                      {formatDate(latestUpdateDate)}
                                    </div>
                                    {formatTime(latestUpdateDate) && (
                                      <div className="text-[10px] text-gray-400">
                                        {formatTime(latestUpdateDate)}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              ) : (
                                <Minus className="w-4 h-4 text-gray-400" />
                              )}
                            </div>
                          </td>
                        )}
                        {datasetColumns.showSubnationalData && (
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              {subnationalLink ? (
                                <a
                                  href={subnationalLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center space-x-2 text-sm font-medium text-blue-600 hover:text-blue-800 transition-colors"
                                >
                                  <ExternalLink className="w-4 h-4" />
                                  <span>Uploaded</span>
                                </a>
                              ) : (
                                <Minus className="w-4 h-4 text-gray-400" />
                              )}
                            </div>
                          </td>
                        )}
                        {datasetColumns.showIRDiscriminating && (
                          <td className="px-6 py-4 whitespace-nowrap">
                            {(() => {
                              const count = irEventCountMap.get(unit.id) ?? 0;
                              return count > 0 ? (
                                <span className="inline-flex items-center px-2.5 py-1 rounded-full text-sm font-semibold bg-violet-100 text-violet-800 border border-violet-200">
                                  {count}
                                </span>
                              ) : (
                                <Minus className="w-4 h-4 text-gray-400" />
                              );
                            })()}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Regional Summary Table */}
      {organisationUnits.length > 0 && (
        <div className="bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden">
          <div className="bg-gradient-to-r from-emerald-50 to-teal-50 p-6 border-b border-gray-200">
            <div className="flex items-center space-x-3 mb-4">
              <BarChart3 className="w-6 h-6 text-emerald-600" />
              <h2 className="text-2xl font-bold text-gray-900">Regional Summary</h2>
            </div>
            <p className="text-gray-600">
              Summary statistics by WHO region for {selectedPeriod} data collection period
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900 uppercase tracking-wider">
                    Region
                  </th>
                  <th className="px-6 py-4 text-center text-sm font-semibold text-gray-900 uppercase tracking-wider">
                    Expected Forms
                  </th>
                  <th className="px-6 py-4 text-center text-sm font-semibold text-gray-900 uppercase tracking-wider">
                    Form Status
                  </th>
                  {COLUMN_VISIBILITY.showNationalPolicies && (
                    <th className="px-6 py-4 text-center text-sm font-semibold text-gray-900 uppercase tracking-wider">
                      National Policies
                    </th>
                  )}
                  {COLUMN_VISIBILITY.showAntimalarialPolicy && (
                    <th className="px-6 py-4 text-center text-sm font-semibold text-gray-900 uppercase tracking-wider">
                      Antimalarial Policy
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {regionalData.map((region, index) => (
                  <tr 
                    key={region.region} 
                    className={`hover:bg-gray-50 transition-colors ${index % 2 === 0 ? 'bg-white' : 'bg-gray-25'}`}
                  >
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm font-medium text-gray-900">
                        {region.region}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-center">
                      <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-blue-100 text-blue-800">
                        {region.expectedForms}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-center">
                      <div className="flex flex-col items-center space-y-1">
                        <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-emerald-100 text-emerald-800">
                          {region.mainFormsCompleted}
                        </span>
                        <span className="text-xs text-gray-500">
                          {region.expectedForms > 0 ? Math.round((region.mainFormsCompleted / region.expectedForms) * 100) : 0}%
                        </span>
                      </div>
                    </td>
                    {COLUMN_VISIBILITY.showNationalPolicies && (
                      <td className="px-6 py-4 whitespace-nowrap text-center">
                        <div className="flex flex-col items-center space-y-1">
                          <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-purple-100 text-purple-800">
                            {region.nationalPoliciesCompleted}
                          </span>
                          <span className="text-xs text-gray-500">
                            {region.expectedForms > 0 ? Math.round((region.nationalPoliciesCompleted / region.expectedForms) * 100) : 0}%
                          </span>
                        </div>
                      </td>
                    )}
                    {COLUMN_VISIBILITY.showAntimalarialPolicy && (
                      <td className="px-6 py-4 whitespace-nowrap text-center">
                        <div className="flex flex-col items-center space-y-1">
                          <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-orange-100 text-orange-800">
                            {region.antimalarialPolicyCompleted}
                          </span>
                          <span className="text-xs text-gray-500">
                            {region.expectedForms > 0 ? Math.round((region.antimalarialPolicyCompleted / region.expectedForms) * 100) : 0}%
                          </span>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
                
                {/* Global Totals Row */}
                <tr className="bg-gradient-to-r from-gray-100 to-gray-50 border-t-2 border-gray-300">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm font-bold text-gray-900 flex items-center space-x-2">
                      <BarChart3 className="w-4 h-4" />
                      <span>{globalTotals.region}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-center">
                    <span className="inline-flex items-center px-4 py-2 rounded-full text-sm font-bold bg-blue-200 text-blue-900 border-2 border-blue-300">
                      {globalTotals.expectedForms}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-center">
                    <div className="flex flex-col items-center space-y-1">
                      <span className="inline-flex items-center px-4 py-2 rounded-full text-sm font-bold bg-emerald-200 text-emerald-900 border-2 border-emerald-300">
                        {globalTotals.mainFormsCompleted}
                      </span>
                      <span className="text-xs font-semibold text-gray-700">
                        {globalTotals.expectedForms > 0 ? Math.round((globalTotals.mainFormsCompleted / globalTotals.expectedForms) * 100) : 0}%
                      </span>
                    </div>
                  </td>
                  {COLUMN_VISIBILITY.showNationalPolicies && (
                    <td className="px-6 py-4 whitespace-nowrap text-center">
                      <div className="flex flex-col items-center space-y-1">
                        <span className="inline-flex items-center px-4 py-2 rounded-full text-sm font-bold bg-purple-200 text-purple-900 border-2 border-purple-300">
                          {globalTotals.nationalPoliciesCompleted}
                        </span>
                        <span className="text-xs font-semibold text-gray-700">
                          {globalTotals.expectedForms > 0 ? Math.round((globalTotals.nationalPoliciesCompleted / globalTotals.expectedForms) * 100) : 0}%
                        </span>
                      </div>
                    </td>
                  )}
                  {COLUMN_VISIBILITY.showAntimalarialPolicy && (
                    <td className="px-6 py-4 whitespace-nowrap text-center">
                      <div className="flex flex-col items-center space-y-1">
                        <span className="inline-flex items-center px-4 py-2 rounded-full text-sm font-bold bg-orange-200 text-orange-900 border-2 border-orange-300">
                          {globalTotals.antimalarialPolicyCompleted}
                        </span>
                        <span className="text-xs font-semibold text-gray-700">
                          {globalTotals.expectedForms > 0 ? Math.round((globalTotals.antimalarialPolicyCompleted / globalTotals.expectedForms) * 100) : 0}%
                        </span>
                      </div>
                    </td>
                  )}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};