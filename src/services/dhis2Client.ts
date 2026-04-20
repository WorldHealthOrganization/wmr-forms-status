import axios, { AxiosInstance, AxiosResponse } from 'axios';
import { DHIS2Response, DHIS2Error } from '../types/dhis2';
import { devLog } from '../utils/dev';

class DHIS2Client {
  private client: AxiosInstance;
  private baseURL: string;
  private apiToken: string;
  private username: string;
  private password: string;
  private useSessionAuth: boolean;

  constructor() {
    this.apiToken = import.meta.env.VITE_DHIS2_API_TOKEN || '';
    this.username = import.meta.env.VITE_DHIS2_USERNAME || '';
    this.password = import.meta.env.VITE_DHIS2_PASSWORD || '';
    this.useSessionAuth = import.meta.env.PROD;

    // In development use the Vite proxy (/dhis2-api → DHIS2 server) to avoid
    // CORS issues. In production, prefer the current DHIS2 session on same origin.
    const configuredURL = import.meta.env.VITE_DHIS2_BASE_URL || '';
    this.baseURL = import.meta.env.DEV
      ? '/dhis2-api' + (configuredURL.match(/\/api(\/.*)?$/)?.[0] || '/api')
      : this.getProductionApiBase();

    devLog.log('DHIS2 Client Configuration:');
    devLog.log('Base URL:', this.baseURL);
    devLog.log('Username:', this.username ? `${this.username.substring(0, 3)}***` : 'Not set');
    devLog.log('API Token:', this.apiToken ? 'Set (****)' : 'Not set');

    // Keep headers minimal — extra headers (X-Requested-With, Cache-Control, Pragma)
    // trigger CORS preflight OPTIONS requests that DHIS2 may reject.
    const headers: Record<string, string> = {
      'Accept': 'application/json',
    };

    let auth = undefined;

    // In installed/prod mode, use the browser's current DHIS2 session.
    // In dev mode, keep explicit auth support for local/ngrok workflows.
    if (this.useSessionAuth) {
      devLog.log('Using current DHIS2 session authentication');
    } else if (this.apiToken) {
      // Authentication priority in dev: API Token > Username/Password > No Auth
      headers['Authorization'] = `ApiToken ${this.apiToken}`;
      devLog.log('Using API Token authentication');
    } else if (this.username && this.password) {
      auth = {
        username: this.username,
        password: this.password
      };
      devLog.log('Using Basic authentication (username/password)');
    } else {
      devLog.log('No authentication configured - using public access');
    }

    this.client = axios.create({
      baseURL: this.baseURL,
      headers,
      auth,
      timeout: 60000, // Increased timeout for ngrok
      // Critical settings for ngrok CORS issues
      maxRedirects: 5, // Allow some redirects for ngrok
      withCredentials: this.useSessionAuth, // send session cookies when embedded in DHIS2
      validateStatus: function (status) {
        // Accept 2xx and 3xx status codes
        return status >= 200 && status < 400;
      },
    });

    // Request interceptor for debugging
    this.client.interceptors.request.use(
      (config) => {
        const fullUrl = `${config.baseURL}/${config.url}`;
        devLog.log(`DHIS2 API Request: ${config.method?.toUpperCase()} ${fullUrl}`);
        if (config.params) {
          devLog.log('Request params:', config.params);
        }
        if (config.auth) {
          devLog.log('Using Basic Auth for user:', config.auth.username);
        }
        return config;
      },
      (error) => Promise.reject(error)
    );

    // Response interceptor for error handling
    this.client.interceptors.response.use(
      (response: AxiosResponse) => {
        const fullUrl = `${response.config.baseURL}/${response.config.url}`;
        devLog.log(`DHIS2 API Response: ${response.status} ${fullUrl}`);
        return response;
      },
      (error) => {
        const fullUrl = error.config ? `${error.config.baseURL}/${error.config.url}` : 'Unknown URL';
        devLog.error(`DHIS2 API Error: ${fullUrl}`, error.response?.data || error.message);
        
        if (error.response?.status === 401) {
          if (this.useSessionAuth) {
            throw new Error('Authentication failed for the current DHIS2 session. Please log in again and reopen the app.');
          }
          const authMethod = this.apiToken ? 'API Token' : this.username ? 'Username/Password' : 'No Auth';
          throw new Error(`Authentication failed using ${authMethod}. Please check your credentials in the .env file. Current username: ${this.username || 'not set'}`);
        }
        
        if (error.response?.status === 403) {
          throw new Error('Access forbidden - Your account may not have sufficient permissions to access this resource');
        }
        
        if (error.response?.status === 404) {
          throw new Error(`DHIS2 endpoint not found: ${fullUrl}. Check if your ngrok tunnel URL is correct and the DHIS2 instance is running`);
        }
        
        if (error.response?.status === 500) {
          throw new Error('DHIS2 server error - There may be an issue with your DHIS2 instance');
        }
        
        if (error.response?.data) {
          const dhis2Error: DHIS2Error = error.response.data;
          throw new Error(`DHIS2 API Error (${error.response.status}): ${dhis2Error.message || error.message}`);
        }
        
        if (error.code === 'ECONNABORTED') {
          throw new Error('Request timeout - DHIS2 server via ngrok is taking too long to respond');
        }
        
        if (error.code === 'ERR_NETWORK') {
          throw new Error(this.useSessionAuth
            ? 'Network error - Unable to connect to the current DHIS2 server session.'
            : 'Network error - Unable to connect to DHIS2 server via ngrok. Please verify: 1) ngrok tunnel is running, 2) URL is correct, 3) internet connection is stable');
        }
        
        // Handle CORS-related errors specifically
        if (error.message && error.message.includes('CORS')) {
          throw new Error('CORS error detected. Please ensure your DHIS2 instance has the correct CORS configuration for your domain');
        }
        
        throw new Error(`Connection failed: ${error.message}`);
      }
    );
  }

  private getProductionApiBase(): string {
    // Typical installed app path:
    // /<context>/api/apps/<app-namespace>/index.html
    // API should then be /<context>/api
    const path = window.location.pathname || '';
    const appsIndex = path.indexOf('/api/apps/');
    if (appsIndex >= 0) {
      const contextPath = path.slice(0, appsIndex);
      return `${contextPath}/api`;
    }
    // Safe fallback when app path shape differs.
    return '/api';
  }

  async get<T>(endpoint: string, params?: Record<string, any>): Promise<DHIS2Response<T>> {
    const response = await this.client.get(endpoint, { params });
    return response.data;
  }

  async post<T>(endpoint: string, data: any): Promise<T> {
    const response = await this.client.post(endpoint, data);
    return response.data;
  }

  async put<T>(endpoint: string, data: any): Promise<T> {
    const response = await this.client.put(endpoint, data);
    return response.data;
  }

  async patch<T>(endpoint: string, data: any): Promise<T> {
    const response = await this.client.patch(endpoint, data);
    return response.data;
  }

  async delete(endpoint: string): Promise<void> {
    await this.client.delete(endpoint);
  }

  async testConnection(): Promise<boolean> {
    try {
      devLog.log('Testing connection to DHIS2...');
      devLog.log('Testing URL:', `${this.baseURL}/system/info`);
      devLog.log('Auth method:', this.getAuthMethod());
      await this.get('system/info');
      devLog.log('Connection test successful');
      return true;
    } catch (error) {
      devLog.error('DHIS2 connection test failed:', error);
      return false;
    }
  }

  async getCurrentUser() {
    try {
      const response = await this.get('me', {
        fields: 'id,name,displayName,email,organisationUnits[id,name,displayName]'
      });
      return response;
    } catch (error) {
      devLog.error('Error getting current user:', error);
      // If we can't get user info, return basic info based on auth method
      if (this.username) {
        return {
          id: 'authenticated-user',
          name: this.username,
          displayName: `User: ${this.username}`,
          email: `${this.username}@dhis2.org`,
          organisationUnits: []
        };
      } else {
        return {
          id: 'anonymous-user',
          name: 'Anonymous User',
          displayName: 'Anonymous Access',
          email: 'anonymous@dhis2.org',
          organisationUnits: []
        };
      }
    }
  }

  getBaseURL(): string {
    return this.baseURL;
  }

  getAuthMethod(): string {
    if (this.useSessionAuth) return 'Session Authentication';
    if (this.apiToken) return 'API Token';
    if (this.username && this.password) return 'Username/Password';
    return 'No Authentication';
  }
}

export const dhis2Client = new DHIS2Client();