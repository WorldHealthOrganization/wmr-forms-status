import { dhis2Client } from './dhis2Client';
import { 
  OrganisationUnit, 
  DataSet, 
  User, 
  CompletenessResponse, 
  SQLViewResponse,
  DataApprovalResponse,
  LatestUpdateData,
  DatasetCompleteness,
  DataElement,
  DataSetElement,
  DataValue,
  DataValueResponse
} from '../types/dhis2';
import { devLog } from '../utils/dev';
import { CONTACT_DATA_ELEMENT_IDS } from '../config/completenessGroups';

/**
 * Lightweight per-row form-progress signal used to drive the Form Status
 * column without running a full completeness calculation.
 *
 *  - 'none'         → no data values exist for this orgUnit + period + dataset
 *  - 'contact-only' → only Contact-Information elements have been filled in
 *  - 'has-data'     → at least one non-Contact-Information element has a value
 */
export type FormProgress = 'none' | 'contact-only' | 'has-data';

export class DHIS2Api {
  // Cache for the user's root organization unit
  private static userRootOrgUnit: string | null = null;

  // Get the user's root organization unit based on access levels
  static async getUserRootOrganizationUnit(): Promise<string | null> {
    // Return cached value if available
    if (this.userRootOrgUnit) {
      return this.userRootOrgUnit;
    }

    try {
      devLog.log('Determining user\'s root organization unit...');
      
      // Try level 1 first
      devLog.log('Checking level 1 organization units...');
      let response = await dhis2Client.get('me.json', {
        fields: 'organisationUnits[id,name,displayName,level]',
        filter: 'organisationUnits.level:eq:1'
      });
      
      if (response.organisationUnits && response.organisationUnits.length > 0) {
        this.userRootOrgUnit = response.organisationUnits[0].id;
        devLog.log('Found level 1 org unit:', this.userRootOrgUnit, response.organisationUnits[0].name);
        return this.userRootOrgUnit;
      }
      
      // Try level 2 if level 1 is empty
      devLog.log('Level 1 empty, checking level 2 organization units...');
      response = await dhis2Client.get('me.json', {
        fields: 'organisationUnits[id,name,displayName,level]',
        filter: 'organisationUnits.level:eq:2'
      });
      
      if (response.organisationUnits && response.organisationUnits.length > 0) {
        this.userRootOrgUnit = response.organisationUnits[0].id;
        devLog.log('Found level 2 org unit:', this.userRootOrgUnit, response.organisationUnits[0].name);
        return this.userRootOrgUnit;
      }
      
      // Try level 3 if level 2 is empty
      devLog.log('Level 2 empty, checking level 3 organization units...');
      response = await dhis2Client.get('me.json', {
        fields: 'organisationUnits[id,name,displayName,level]',
        filter: 'organisationUnits.level:eq:3'
      });
      
      if (response.organisationUnits && response.organisationUnits.length > 0) {
        this.userRootOrgUnit = response.organisationUnits[0].id;
        devLog.log('Found level 3 org unit:', this.userRootOrgUnit, response.organisationUnits[0].name);
        return this.userRootOrgUnit;
      }
      
      // If no organization units found at any level, fall back to hardcoded value
      devLog.warn('No organization units found at levels 1-3, using fallback');
      this.userRootOrgUnit = 'H8RixfF8ugH'; // Fallback to original hardcoded value
      return this.userRootOrgUnit;
      
    } catch (error) {
      devLog.error('Error determining user root organization unit:', error);
      // Fall back to hardcoded value on error
      this.userRootOrgUnit = 'H8RixfF8ugH';
      return this.userRootOrgUnit;
    }
  }

  // Execute SQL Views on app initialization
  static async initializeSQLViews(): Promise<void> {
    try {
      devLog.log('Executing SQL Views on app initialization...');
      
      // Execute both SQL views
      await Promise.all([
        dhis2Client.get('sqlViews/pgWw2aakZKk/execute'),
        // Note: DCwcfyLu156 requires period parameter, but execute doesn't need it
        // Period will be passed when fetching data
        dhis2Client.get('sqlViews/DCwcfyLu156/execute')
      ]);
      
      devLog.log('SQL Views executed successfully');
    } catch (error) {
      devLog.error('Error executing SQL Views:', error);
      // Don't throw error to prevent app from breaking
    }
  }

  // Get latest updates data from SQL View with actual dates
  static async getLatestUpdatesData(): Promise<Map<string, string>> {
    try {
      devLog.log('Fetching latest updates data from SQL View...');
      
      const response = await dhis2Client.get<SQLViewResponse>('sqlViews/pgWw2aakZKk/data.json');
      const latestUpdatesMap = new Map<string, string>();
      
      if (response.listGrid && response.listGrid.rows) {
        // Assuming the SQL view returns: [orgUnitCode, latestDate, ...]
        const currentDate = new Date();
        const currentYear = currentDate.getFullYear();
        
        response.listGrid.rows.forEach(row => {
          if (row[0] && row[1]) { // First column: org unit code, Second column: latest date
            const orgUnitCode = row[0];
            let latestDate = row[1];
            
            // Validate and filter out future dates or suspicious dates
            try {
              const parsedDate = new Date(latestDate);
              const dateYear = parsedDate.getFullYear();
              
              // Filter out dates that are too far in the future (more than 1 year ahead)
              // or before 2000 (likely data errors)
              if (dateYear > currentYear + 1 || dateYear < 2000) {
                devLog.warn(`Suspicious date for ${orgUnitCode}: ${latestDate} (year: ${dateYear})`);
                // Skip this entry or set to null
                return;
              }
              
              // Store the date string as-is (will be formatted in the UI)
              latestUpdatesMap.set(orgUnitCode, latestDate);
            } catch (parseError) {
              devLog.warn(`Could not parse date for ${orgUnitCode}: ${latestDate}`);
              // Skip invalid dates
            }
          }
        });
        
        devLog.log('Latest updates data loaded:', latestUpdatesMap.size, 'records');
        
        // Log sample dates for debugging
        if (latestUpdatesMap.size > 0) {
          const sampleEntries = Array.from(latestUpdatesMap.entries()).slice(0, 5);
          devLog.log('Sample latest update dates:', sampleEntries.map(([code, date]) => 
            `${code}: ${date}`
          ).join(', '));
        }
      }
      
      return latestUpdatesMap;
    } catch (error) {
      devLog.error('Error fetching latest updates data:', error);
      return new Map();
    }
  }

  // Get subnational data from SQL View
  static async getSubnationalData(period: string): Promise<Map<string, string>> {
    try {
      devLog.log(`Fetching subnational data from SQL View for period ${period}...`);
      
      const response = await dhis2Client.get<SQLViewResponse>('sqlViews/DCwcfyLu156/data.json', {
        paging: false,
        var: [`sUID:c9p5aky1SCy`, `sYear:${period}`]
      });
      
      const subnationalMap = new Map<string, string>();
      
      if (response.listGrid && response.listGrid.rows) {
        // Assuming the SQL view returns org unit code in first column and value in second column
        response.listGrid.rows.forEach(row => {
          if (row[0] && row[1]) { // First column: org code, second column: value
            subnationalMap.set(row[0], row[1]);
          }
        });
        
        devLog.log('Subnational data loaded:', subnationalMap.size, 'records');
      }
      
      return subnationalMap;
    } catch (error) {
      devLog.error('Error fetching subnational data:', error);
      return new Map();
    }
  }

  // Get data approval status for individual organization units
  static async getDataApprovalStatus(orgUnitIds: string[], period: string): Promise<Map<string, DataApprovalStatus>> {
    try {
      devLog.log('Fetching data approval status for', orgUnitIds.length, 'organization units...');
      
      const approvalMap = new Map<string, DataApprovalStatus>();
      
      // Make individual API calls for each organization unit as specified
      const approvalPromises = orgUnitIds.map(async (orgUnitId) => {
        try {
          const response = await dhis2Client.get<DataApprovalResponse>('dataApprovals', {
            wf: 'H7vRSw3iF2S',
            pe: period,
            ou: orgUnitId
          });
          
          if (response.dataApprovals && response.dataApprovals.length > 0) {
            // Take the first approval status for this org unit
            const approval = response.dataApprovals[0];
            approvalMap.set(orgUnitId, approval);
          }
        } catch (error) {
          devLog.warn(`Error fetching approval status for org unit ${orgUnitId}:`, error);
          // Continue with other org units even if one fails
        }
      });
      
      // Wait for all individual API calls to complete
      await Promise.all(approvalPromises);
      
      devLog.log('Data approval status loaded:', approvalMap.size, 'records');
      return approvalMap;
    } catch (error) {
      devLog.error('Error fetching data approval status:', error);
      return new Map();
    }
  }

  // Get completeness data for multiple datasets in one API call
  static async getMultipleDatasetCompleteness(period: string = '2023'): Promise<DatasetCompleteness> {
    try {
      devLog.log('Starting getMultipleDatasetCompleteness call');
      devLog.log('Period:', period);
      
      // Get the user's root organization unit dynamically
      const rootOrgUnit = await this.getUserRootOrganizationUnit();
      
      const params = {
        paging: false,
        dataSet: ['CWuqJ3dtQC4', 'IXuqhJzEYP9', 'Cm6vhZilyPa'],
        startDate: `${period}-01-01`,
        endDate: `${period}-12-31`,
        orgUnit: rootOrgUnit,
        children: 'true'
      };
      
      devLog.log('Request parameters:', params);
      devLog.log('Using organization unit:', rootOrgUnit);
      
      const response = await dhis2Client.get<CompletenessResponse>('completeDataSetRegistrations', params);
      
      devLog.log('Multiple dataset completeness API response received');
      devLog.log('📊 Response type:', typeof response);
      devLog.log('📊 Response keys:', Object.keys(response || {}));
      
      const completenessMap: DatasetCompleteness = {};
      
      if (response && response.completeDataSetRegistrations) {
        devLog.log('Number of completeness records:', response.completeDataSetRegistrations.length);
        
        // Organize completeness data by orgUnit and dataset
        response.completeDataSetRegistrations.forEach(record => {
          if (!completenessMap[record.organisationUnit]) {
            completenessMap[record.organisationUnit] = {};
          }
          completenessMap[record.organisationUnit][record.dataSet] = record;
        });
        
        devLog.log('Organized completeness data for', Object.keys(completenessMap).length, 'organization units');
      } else {
        devLog.warn('No completeDataSetRegistrations found in response');
      }
      
      return completenessMap;
    } catch (error) {
      devLog.error('Error in getMultipleDatasetCompleteness:', error);
      devLog.error('Error details:', {
        message: error instanceof Error ? error.message : 'Unknown error',
        stack: error instanceof Error ? error.stack : undefined,
        response: (error as any)?.response?.data,
        status: (error as any)?.response?.status
      });
      throw error;
    }
  }

  // Legacy method for backward compatibility
  static async getCompletenessData(period: string = '2023'): Promise<CompletenessResponse> {
    try {
      const completenessMap = await this.getMultipleDatasetCompleteness(period);
      
      // Convert back to the old format for backward compatibility
      const completeDataSetRegistrations: any[] = [];
      Object.keys(completenessMap).forEach(orgUnitId => {
        Object.keys(completenessMap[orgUnitId]).forEach(datasetId => {
          completeDataSetRegistrations.push(completenessMap[orgUnitId][datasetId]);
        });
      });
      
      return { completeDataSetRegistrations };
    } catch (error) {
      devLog.error('Error in getCompletenessData:', error);
      throw error;
    }
  }

  static async getDataSets(): Promise<DataSet[]> {
    try {
      const response = await dhis2Client.get<DataSet>('dataSets', {
        fields: 'id,name,displayName,code,description,periodType,created,lastUpdated,organisationUnits[id,name,displayName,shortName,code,level,path,parent[id,name,displayName,shortName]]',
        paging: false
      });
      return response.dataSets || [];
    } catch (error) {
      devLog.error('Error fetching datasets:', error);
      throw error;
    }
  }

  static async getDataSet(dataSetId: string): Promise<DataSet | null> {
    try {
      const response = await dhis2Client.get<DataSet>(`dataSets/${dataSetId}`, {
        fields: 'id,name,displayName,code,description,periodType,created,lastUpdated,organisationUnits[id,name,displayName,shortName,code,level,path,parent[id,name,displayName,shortName],geometry]'
      });
      return response as unknown as DataSet;
    } catch (error) {
      devLog.error('Error fetching dataset:', error);
      return null;
    }
  }

  static async getOrganisationUnitsForDataSet(dataSetId: string): Promise<OrganisationUnit[]> {
    const dataSet = await this.getDataSet(dataSetId);
    return dataSet?.organisationUnits || [];
  }

  static async getOrganisationUnits(page = 1, pageSize = 50): Promise<{
    organisationUnits: OrganisationUnit[];
    pager: any;
  }> {
    try {
      const response = await dhis2Client.get<OrganisationUnit>('organisationUnits', {
        fields: 'id,name,displayName,shortName,code,level,path,parent[id,name,displayName,shortName],geometry',
        page,
        pageSize
      });
      
      return {
        organisationUnits: response.organisationUnits || [],
        pager: response.pager
      };
    } catch (error) {
      devLog.error('Error fetching organization units:', error);
      throw error;
    }
  }

  static async searchOrganisationUnits(query: string): Promise<OrganisationUnit[]> {
    try {
      const response = await dhis2Client.get<OrganisationUnit>('organisationUnits', {
        fields: 'id,name,displayName,shortName,code,level,path,parent[id,name,displayName,shortName]',
        filter: `name:ilike:${query}`,
        paging: false
      });
      return response.organisationUnits || [];
    } catch (error) {
      devLog.error('Error searching organization units:', error);
      throw error;
    }
  }

  static async testConnection(): Promise<boolean> {
    return dhis2Client.testConnection();
  }

  static async getCurrentUser(): Promise<User> {
    const response = await dhis2Client.getCurrentUser();
    return response as User;
  }

  static async getSystemInfo() {
    try {
      const response = await dhis2Client.get('system/info');
      return response;
    } catch (error) {
      devLog.error('Error fetching system info:', error);
      throw error;
    }
  }

  // Get data elements for a dataset with their section assignments.
  // Sections in DHIS2 are a dataset-level concept (not a property of
  // dataSetElement), so we fetch them separately and build a reverse map
  // from dataElement.id → section before assembling the final list.
  static async getDataSetElements(dataSetId: string): Promise<DataSetElement[]> {
    try {
      devLog.log('Fetching data elements and sections for dataset:', dataSetId);

      const response = await dhis2Client.get<{
        dataSetElements: any[];
        sections: any[];
      }>(`dataSets/${dataSetId}`, {
        fields: [
          'dataSetElements[dataElement[id,name,displayName,code,categoryCombo[id,name]]]',
          'sections[id,name,displayName,dataElements[id]]',
        ].join(','),
      });

      // Build reverse map: dataElement.id → section metadata
      const elementToSection = new Map<string, { id: string; name: string; displayName: string }>();
      (response.sections || []).forEach((sec: any) => {
        const sectionMeta = {
          id: sec.id,
          name: sec.name,
          displayName: sec.displayName || sec.name,
        };
        (sec.dataElements || []).forEach((de: any) => {
          elementToSection.set(de.id, sectionMeta);
        });
      });

      devLog.log(`Section map built: ${elementToSection.size} elements mapped to ${(response.sections || []).length} sections`);

      const elements: DataSetElement[] = [];
      (response.dataSetElements || []).forEach((dse: any) => {
        if (dse.dataElement) {
          elements.push({
            dataElement: {
              id: dse.dataElement.id,
              name: dse.dataElement.name,
              displayName: dse.dataElement.displayName,
              code: dse.dataElement.code,
              categoryCombo: dse.dataElement.categoryCombo,
            },
            section: elementToSection.get(dse.dataElement.id),
          });
        }
      });

      devLog.log('Fetched', elements.length, 'data elements');
      return elements;
    } catch (error) {
      devLog.error('Error fetching data elements:', error);
      throw error;
    }
  }

  // Get event counts for the IR Discriminating Concentration program (irWM7sO5CpE)
  // for the year AFTER the selected reporting period (period + 1), at each org unit
  // including all descendant levels (country + sub-national).
  static async getIREventCounts(orgUnitIds: string[], period: string): Promise<Map<string, number>> {
    const IR_PROGRAM_UID = 'irWM7sO5CpE';
    const nextPeriod = (parseInt(period) + 1).toString();
    const startDate = `${nextPeriod}-01-01`;
    const endDate = `${nextPeriod}-12-31`;

    devLog.log(`Fetching IR event counts for ${orgUnitIds.length} org units in ${nextPeriod}...`);

    const countMap = new Map<string, number>();

    const countPromises = orgUnitIds.map(async (orgUnitId) => {
      try {
        const response = await dhis2Client.get<any>('events', {
          program: IR_PROGRAM_UID,
          orgUnit: orgUnitId,
          ouMode: 'DESCENDANTS',
          startDate,
          endDate,
          paging: false,
          fields: 'event',
        });
        countMap.set(orgUnitId, (response?.events || []).length);
      } catch (error) {
        devLog.warn(`Error fetching IR event count for ${orgUnitId}:`, error);
        countMap.set(orgUnitId, 0);
      }
    });

    await Promise.all(countPromises);
    devLog.log(`IR event counts loaded for ${countMap.size} org units`);
    return countMap;
  }

  // Lightweight tri-state check used to drive the Form Status column at startup.
  // Fetches just the dataElement IDs of any saved values for this org unit +
  // period + dataset (no actual values), then classifies the row as:
  //   'none'         — no values exist
  //   'contact-only' — only contact-info elements have values
  //   'has-data'     — at least one non-contact element has a value
  // The response is small because we request only the dataElement field.
  static async getFormProgress(
    orgUnitId: string,
    period: string,
    dataSetId: string
  ): Promise<FormProgress> {
    try {
      const response = await dhis2Client.get<any>('dataValueSets', {
        dataSet: dataSetId,
        orgUnit: orgUnitId,
        period,
        paging: false,
        fields: 'dataElement',
      });
      const values: Array<{ dataElement: string }> = response?.dataValues ?? [];
      if (values.length === 0) return 'none';
      const hasNonContact = values.some(
        (dv) => !CONTACT_DATA_ELEMENT_IDS.has(dv.dataElement)
      );
      return hasNonContact ? 'has-data' : 'contact-only';
    } catch {
      return 'none';
    }
  }

  // Batch lightweight progress check for multiple org units.
  static async getFormProgressMap(
    orgUnitIds: string[],
    period: string,
    dataSetId: string
  ): Promise<Map<string, FormProgress>> {
    const progressMap = new Map<string, FormProgress>();
    await Promise.all(
      orgUnitIds.map(async (id) => {
        progressMap.set(id, await this.getFormProgress(id, period, dataSetId));
      })
    );
    devLog.log(`Form progress map loaded for ${progressMap.size} org units`);
    return progressMap;
  }

  // Get data approval state for each org unit (single approval level).
  static async getApprovalStatuses(orgUnitIds: string[], period: string): Promise<Map<string, string>> {
    const WORKFLOW_UID = 'H7vRSw3iF2S';
    const approvalMap = new Map<string, string>();
    await Promise.all(
      orgUnitIds.map(async (orgUnitId) => {
        try {
          const response = await dhis2Client.get<any>('dataApprovals', {
            wf: WORKFLOW_UID,
            pe: period,
            ou: orgUnitId,
          });
          const state = response?.dataApprovals?.[0]?.state ?? response?.state ?? null;
          if (state) approvalMap.set(orgUnitId, state);
        } catch {
          // silently skip — approval not configured for this unit
        }
      })
    );
    devLog.log(`Approval statuses loaded for ${approvalMap.size} org units`);
    return approvalMap;
  }

  // Remove the formal completion registration for a dataset+org unit+period.
  // The caller must unapprove first if the data has already been approved.
  static async uncompleteDataSet(orgUnitId: string, period: string, dataSetId: string): Promise<void> {
    devLog.log(`Un-completing dataset ${dataSetId} for org unit ${orgUnitId} period ${period}`);
    await dhis2Client.delete(
      `completeDataSetRegistrations?ds=${dataSetId}&pe=${period}&ou=${orgUnitId}`
    );
    devLog.log('Dataset un-completed successfully');
  }

  // Remove the approval for a dataset+org unit+period at the current workflow level.
  static async unapproveDataSet(orgUnitId: string, period: string): Promise<void> {
    const WORKFLOW_UID = 'H7vRSw3iF2S';
    devLog.log(`Unapproving data for org unit ${orgUnitId} period ${period}`);
    await dhis2Client.delete(
      `dataApprovals?wf=${WORKFLOW_UID}&pe=${period}&ou=${orgUnitId}`
    );
    devLog.log('Data unapproved successfully');
  }

  // Get data values for an organization unit and period.
  // Fetches all values for the dataset in one short URL request, then filters
  // client-side to the requested element IDs (avoids 414 URI Too Long errors
  // when hundreds of dataElement params would be appended to the query string).
  static async getDataValues(
    orgUnitId: string,
    period: string,
    dataSetId: string,
    dataElementIds?: string[]
  ): Promise<DataValue[]> {
    try {
      devLog.log(`Fetching data values for orgUnit: ${orgUnitId}, period: ${period}`);

      const params: Record<string, any> = {
        dataSet: dataSetId,
        orgUnit: orgUnitId,
        period: period,
        paging: false,
      };

      const response = await dhis2Client.get<DataValueResponse>('dataValueSets', params);
      let dataValues = response.dataValues || [];

      // Filter to the requested elements client-side — no query string bloat
      if (dataElementIds && dataElementIds.length > 0) {
        const idSet = new Set(dataElementIds);
        dataValues = dataValues.filter(dv => idSet.has(dv.dataElement));
      }

      devLog.log(`Fetched ${dataValues.length} data values for period ${period}`);
      return dataValues;
    } catch (error) {
      devLog.error('Error fetching data values:', error);
      return [];
    }
  }
}