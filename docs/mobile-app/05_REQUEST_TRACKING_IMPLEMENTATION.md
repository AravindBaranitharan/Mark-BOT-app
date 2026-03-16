# 📊 GOAT ERP - Request Tracking Implementation Plan

**Version:** 1.0  
**Last Updated:** December 2024  
**Strategy:** Option C (Path + Header)

---

## Table of Contents

1. [Overview](#overview)
2. [Tracking Strategy](#tracking-strategy)
3. [Implementation Details](#implementation-details)
4. [Mobile App Implementation](#mobile-app-implementation)
5. [Backend Implementation](#backend-implementation)
6. [Analytics Integration](#analytics-integration)
7. [Monitoring & Logging](#monitoring--logging)

---

## Overview

### Purpose

Track and differentiate requests coming from the mobile app vs the web application to:
- Monitor mobile app usage
- Identify mobile-specific issues
- Analyze user behavior
- Plan capacity and scaling
- Debug mobile-specific problems

### Strategy: Option C

**Path-Based Tracking**:
- All mobile requests go through `/api/mobile/*`
- Easy to identify in logs and analytics

**Header-Based Tracking**:
- All mobile requests include `X-Platform: mobile` header
- Additional metadata via headers

**Benefits**:
- Clear separation in logs
- Easy filtering in analytics
- Additional metadata for debugging
- No impact on web app

---

## Tracking Strategy

### Request Identification

**Mobile Requests**:
- Path: `/api/mobile/*`
- Header: `X-Platform: mobile`
- Additional headers:
  - `X-App-Version: 1.0.0`
  - `X-Device-Type: ios|android`
  - `X-Device-ID: unique-device-id`

**Web Requests**:
- Path: `/api/*` (not `/api/mobile/*`)
- No `X-Platform` header (or `X-Platform: web`)

### Tracking Points

1. **API Route Level**: Log all requests with metadata
2. **Middleware Level**: Track before route handler
3. **Analytics Level**: Send events to Google Analytics
4. **Monitoring Level**: Track in monitoring tools

---

## Implementation Details

### Request Metadata

**Standard Headers** (Mobile App):
```
X-Platform: mobile
X-App-Version: 1.0.0
X-Device-Type: ios|android
X-Device-ID: <unique-device-id>
X-OS-Version: iOS 17.0 / Android 14
```

**Optional Headers**:
```
X-User-Agent: GOAT-ERP-Mobile/1.0.0
X-Request-ID: <unique-request-id>
```

### Response Metadata

**Standard Response** (Mobile):
```json
{
  "success": true,
  "data": {...},
  "meta": {
    "version": "1.0",
    "platform": "mobile",
    "requestId": "<unique-request-id>"
  }
}
```

---

## Mobile App Implementation

### API Client Setup

**File**: `src/services/api/client.ts`

```typescript
import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import DeviceInfo from 'react-native-device-info';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

// Create axios instance
const apiClient = axios.create({
  baseURL: `${API_BASE_URL}/api/mobile`,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor - Add tracking headers
apiClient.interceptors.request.use(
  async (config) => {
    // Get stored token
    const token = await AsyncStorage.getItem('authToken');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // Add platform tracking headers
    config.headers['X-Platform'] = 'mobile';
    config.headers['X-App-Version'] = DeviceInfo.getVersion();
    config.headers['X-Device-Type'] = Platform.OS; // 'ios' or 'android'
    config.headers['X-Device-ID'] = await DeviceInfo.getUniqueId();
    config.headers['X-OS-Version'] = `${Platform.OS} ${DeviceInfo.getSystemVersion()}`;
    config.headers['X-User-Agent'] = `GOAT-ERP-Mobile/${DeviceInfo.getVersion()}`;

    // Generate unique request ID
    config.headers['X-Request-ID'] = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor - Handle errors
apiClient.interceptors.response.use(
  (response) => {
    return response;
  },
  async (error) => {
    if (error.response?.status === 401) {
      // Token expired, redirect to login
      await AsyncStorage.removeItem('authToken');
      // Navigate to login screen
    }
    return Promise.reject(error);
  }
);

export default apiClient;
```

### Usage in Services

**File**: `src/services/api/tasks.ts`

```typescript
import apiClient from './client';

export const tasksService = {
  async getTasks(params?: { page?: number; limit?: number }) {
    const response = await apiClient.get('/tasks', { params });
    return response.data;
  },

  async createTask(taskData: any) {
    const response = await apiClient.post('/tasks', taskData);
    return response.data;
  },
};
```

---

## Backend Implementation

### Middleware for Request Tracking

**File**: `src/middleware.ts` (or create new middleware)

```typescript
import { NextRequest, NextResponse } from 'next/server';

export function middleware(request: NextRequest) {
  // Only track API requests
  if (request.nextUrl.pathname.startsWith('/api/')) {
    const isMobile = 
      request.nextUrl.pathname.startsWith('/api/mobile/') ||
      request.headers.get('X-Platform') === 'mobile';

    if (isMobile) {
      // Log mobile request
      console.log('[Mobile Request]', {
        path: request.nextUrl.pathname,
        method: request.method,
        headers: {
          'X-App-Version': request.headers.get('X-App-Version'),
          'X-Device-Type': request.headers.get('X-Device-Type'),
          'X-Device-ID': request.headers.get('X-Device-ID'),
          'X-Request-ID': request.headers.get('X-Request-ID'),
        },
        timestamp: new Date().toISOString(),
      });

      // Send to analytics (if configured)
      // trackMobileRequest(request);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: '/api/:path*',
};
```

### API Route Tracking

**File**: `src/app/api/mobile/tasks/route.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/mobile-auth';

export async function GET(request: NextRequest) {
  // Extract tracking headers
  const appVersion = request.headers.get('X-App-Version');
  const deviceType = request.headers.get('X-Device-Type');
  const deviceId = request.headers.get('X-Device-ID');
  const requestId = request.headers.get('X-Request-ID');

  // Log request with metadata
  console.log('[Mobile API] GET /api/mobile/tasks', {
    requestId,
    appVersion,
    deviceType,
    deviceId,
    timestamp: new Date().toISOString(),
  });

  try {
    const user = await getAuthenticatedUser(request);
    
    if (!user?.id) {
      return NextResponse.json(
        { 
          success: false, 
          error: 'Unauthorized',
          meta: {
            version: '1.0',
            platform: 'mobile',
            requestId,
          },
        },
        { status: 401 }
      );
    }

    // ... business logic

    return NextResponse.json({
      success: true,
      data: tasks,
      meta: {
        version: '1.0',
        platform: 'mobile',
        requestId,
      },
    });
  } catch (error) {
    console.error('[Mobile API] Error:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Internal server error',
        meta: {
          version: '1.0',
          platform: 'mobile',
          requestId,
        },
      },
      { status: 500 }
    );
  }
}
```

### Request Tracking Utility

**File**: `src/lib/utils/request-tracking.ts`

```typescript
import { NextRequest } from 'next/server';

export interface RequestMetadata {
  platform: 'mobile' | 'web';
  appVersion?: string;
  deviceType?: string;
  deviceId?: string;
  requestId?: string;
  userId?: string;
  timestamp: string;
}

export function extractRequestMetadata(request: NextRequest): RequestMetadata {
  const pathname = request.nextUrl.pathname;
  const isMobile = pathname.startsWith('/api/mobile/');

  return {
    platform: isMobile ? 'mobile' : 'web',
    appVersion: request.headers.get('X-App-Version') || undefined,
    deviceType: request.headers.get('X-Device-Type') || undefined,
    deviceId: request.headers.get('X-Device-ID') || undefined,
    requestId: request.headers.get('X-Request-ID') || undefined,
    timestamp: new Date().toISOString(),
  };
}

export function logRequest(request: NextRequest, metadata: RequestMetadata) {
  console.log(`[${metadata.platform.toUpperCase()} Request]`, {
    path: request.nextUrl.pathname,
    method: request.method,
    ...metadata,
  });
}
```

---

## Analytics Integration

### Google Analytics Setup

**File**: `src/lib/analytics/mobile-tracking.ts`

```typescript
import { NextRequest } from 'next/server';

export async function trackMobileRequest(request: NextRequest) {
  const metadata = extractRequestMetadata(request);
  
  // Send to Google Analytics
  // Using Measurement Protocol or Google Analytics 4 API
  
  const event = {
    name: 'mobile_api_request',
    params: {
      endpoint: request.nextUrl.pathname,
      method: request.method,
      app_version: metadata.appVersion,
      device_type: metadata.deviceType,
      platform: metadata.platform,
    },
  };

  // Send to GA4
  // await sendToGoogleAnalytics(event);
}

export async function trackMobileError(
  request: NextRequest,
  error: Error
) {
  const metadata = extractRequestMetadata(request);
  
  const event = {
    name: 'mobile_api_error',
    params: {
      endpoint: request.nextUrl.pathname,
      method: request.method,
      error_message: error.message,
      app_version: metadata.appVersion,
      device_type: metadata.deviceType,
    },
  };

  // Send to GA4
  // await sendToGoogleAnalytics(event);
}
```

### Custom Analytics Dashboard

**Metrics to Track**:
- Total mobile requests per day
- Requests by endpoint
- Requests by app version
- Requests by device type (iOS vs Android)
- Error rates
- Response times
- User activity patterns

---

## Monitoring & Logging

### Logging Structure

**Request Log Format**:
```json
{
  "type": "mobile_request",
  "timestamp": "2024-12-01T10:00:00.000Z",
  "method": "GET",
  "path": "/api/mobile/tasks",
  "status": 200,
  "duration": 150,
  "metadata": {
    "appVersion": "1.0.0",
    "deviceType": "ios",
    "deviceId": "device-123",
    "requestId": "req-456",
    "userId": "user-789"
  }
}
```

### Error Log Format:
```json
{
  "type": "mobile_error",
  "timestamp": "2024-12-01T10:00:00.000Z",
  "method": "POST",
  "path": "/api/mobile/tasks",
  "status": 500,
  "error": "Internal server error",
  "metadata": {
    "appVersion": "1.0.0",
    "deviceType": "android",
    "deviceId": "device-123",
    "requestId": "req-456",
    "userId": "user-789"
  }
}
```

### Logging Implementation

**File**: `src/lib/utils/logger.ts`

```typescript
export function logMobileRequest(
  method: string,
  path: string,
  status: number,
  duration: number,
  metadata: RequestMetadata
) {
  const log = {
    type: 'mobile_request',
    timestamp: new Date().toISOString(),
    method,
    path,
    status,
    duration,
    metadata,
  };

  // Log to console (development)
  if (process.env.NODE_ENV === 'development') {
    console.log(JSON.stringify(log, null, 2));
  }

  // Send to logging service (production)
  // await sendToLoggingService(log);
}
```

### Monitoring Dashboard

**Metrics to Monitor**:
1. **Request Volume**: Requests per hour/day
2. **Error Rate**: Percentage of failed requests
3. **Response Time**: Average response time
4. **Endpoint Usage**: Most used endpoints
5. **Device Distribution**: iOS vs Android
6. **App Version Distribution**: Version adoption

---

## Implementation Checklist

### Mobile App

- [ ] Set up API client with axios
- [ ] Add request interceptor for headers
- [ ] Add `X-Platform: mobile` header
- [ ] Add `X-App-Version` header
- [ ] Add `X-Device-Type` header
- [ ] Add `X-Device-ID` header
- [ ] Add `X-Request-ID` header
- [ ] Test headers are sent correctly

### Backend

- [ ] Create request tracking middleware
- [ ] Extract metadata from headers
- [ ] Log all mobile requests
- [ ] Add request ID to responses
- [ ] Set up Google Analytics integration
- [ ] Set up custom analytics dashboard
- [ ] Set up monitoring alerts

### Testing

- [ ] Verify headers are sent from mobile app
- [ ] Verify headers are received in backend
- [ ] Verify requests are logged correctly
- [ ] Verify analytics events are sent
- [ ] Verify monitoring dashboard shows data

---

## Next Steps

1. Review and approve implementation plan
2. Implement mobile app headers
3. Implement backend tracking
4. Set up analytics
5. Set up monitoring
6. Test end-to-end

---

**Last Updated**: December 2024  
**Status**: Implementation Plan Complete - Ready for Development

