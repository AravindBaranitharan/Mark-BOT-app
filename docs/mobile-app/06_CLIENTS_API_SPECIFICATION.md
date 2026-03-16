# 📋 GOAT ERP - Clients API Specification

**Version:** 1.0  
**Last Updated:** December 2024  
**Endpoint:** `/api/mobile/clients`  
**Method:** `GET`

---

## Overview

This document specifies the API endpoint for fetching client information, including client names, business names (if applicable), and video inventory counts.

---

## Endpoint Details

### Base URL

```
GET /api/mobile/clients
```

### Authentication

- **Required:** Yes
- **Method:** JWT Bearer Token
- **Header:** `Authorization: Bearer <token>`

### Headers

```
Authorization: Bearer <jwt_token>
X-Platform: mobile
X-App-Version: <version>
X-Device-Type: ios|android
Content-Type: application/json
```

---

## Request

### Query Parameters

| Parameter   | Type   | Required | Default | Description                                               |
| ----------- | ------ | -------- | ------- | --------------------------------------------------------- |
| `page`      | number | No       | 1       | Page number for pagination                                |
| `limit`     | number | No       | 100     | Number of items per page (max: 100)                       |
| `sortBy`    | string | No       | "name"  | Sort field (options: "name", "company", "videoInventory") |
| `sortOrder` | string | No       | "asc"   | Sort order (options: "asc", "desc")                       |

### Example Request

```http
GET /api/mobile/clients?page=1&limit=100&sortBy=name&sortOrder=asc
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
X-Platform: mobile
```

---

## Response

### Success Response

**Status Code:** `200 OK`

#### Response Structure

```typescript
{
  success: true;
  data: Client[];
  meta: {
    version: string;
    platform: "mobile";
    pagination?: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  };
}
```

#### Client Object Structure

```typescript
interface Client {
  id: string; // Unique client identifier
  name: string; // Client name (required)
  company?: string | null; // Business/company name (optional)
  email?: string; // Client email (optional)
  videoInventory: number; // Video inventory count (required, default: 0)
}
```

### Response Example

```json
{
  "success": true,
  "data": [
    {
      "id": "client-001",
      "name": "John Doe",
      "company": "Acme Corporation",
      "email": "john.doe@acme.com",
      "videoInventory": 15
    },
    {
      "id": "client-002",
      "name": "Jane Smith",
      "company": null,
      "email": "jane.smith@example.com",
      "videoInventory": 8
    },
    {
      "id": "client-003",
      "name": "Bob Johnson",
      "company": "Tech Solutions Inc",
      "email": "bob@techsolutions.com",
      "videoInventory": 23
    }
  ],
  "meta": {
    "version": "1.0",
    "platform": "mobile",
    "pagination": {
      "page": 1,
      "limit": 100,
      "total": 53,
      "totalPages": 1
    }
  }
}
```

### Paginated Response Example

```json
{
  "success": true,
  "data": [
    {
      "id": "client-001",
      "name": "John Doe",
      "company": "Acme Corporation",
      "videoInventory": 15
    }
    // ... more clients
  ],
  "meta": {
    "version": "1.0",
    "platform": "mobile",
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 53,
      "totalPages": 3
    }
  }
}
```

---

## Error Responses

### 401 Unauthorized

```json
{
  "success": false,
  "error": "Unauthorized",
  "code": "UNAUTHORIZED",
  "meta": {
    "version": "1.0",
    "platform": "mobile"
  }
}
```

### 400 Bad Request

```json
{
  "success": false,
  "error": "Invalid query parameters",
  "code": "VALIDATION_ERROR",
  "details": {
    "limit": "Limit must be between 1 and 100"
  },
  "meta": {
    "version": "1.0",
    "platform": "mobile"
  }
}
```

### 500 Internal Server Error

```json
{
  "success": false,
  "error": "Internal server error",
  "code": "INTERNAL_ERROR",
  "meta": {
    "version": "1.0",
    "platform": "mobile"
  }
}
```

---

## Data Fields Specification

### Required Fields

| Field            | Type   | Description                                                |
| ---------------- | ------ | ---------------------------------------------------------- |
| `id`             | string | Unique identifier for the client (UUID format recommended) |
| `name`           | string | Full name of the client (required, non-empty)              |
| `videoInventory` | number | Count of videos in inventory (required, integer ≥ 0)       |

### Optional Fields

| Field     | Type           | Description                                                                           |
| --------- | -------------- | ------------------------------------------------------------------------------------- |
| `company` | string \| null | Business/company name associated with the client. `null` if no company is associated. |
| `email`   | string         | Client email address (valid email format)                                             |

---

## Business Rules

1. **Video Inventory Count**

   - Must be a non-negative integer (≥ 0)
   - Represents the total count of videos/deliverables for the client
   - Default value is `0` if not specified

2. **Client Name**

   - Required field, cannot be empty or null
   - Should be trimmed of leading/trailing whitespace
   - Case-sensitive for sorting purposes

3. **Company Name**

   - Optional field
   - Can be `null` for individual clients without a business
   - Should be trimmed of leading/trailing whitespace if provided

4. **Sorting**

   - Default sort: Alphabetically by `name` (ascending)
   - Available sort fields: `name`, `company`, `videoInventory`
   - Sort order: `asc` (ascending) or `desc` (descending)

5. **Pagination**
   - Default page: 1
   - Default limit: 100
   - Maximum limit: 100
   - Minimum limit: 1
   - Returns empty array if page exceeds total pages

---

## Implementation Notes

### Database Query

The API should query the clients table and include:

- Client basic information (id, name, email)
- Company/business name (if associated)
- Aggregated video inventory count from related videos/deliverables

### Performance Considerations

- Consider caching client lists for better performance
- Index on `name` and `company` fields for faster sorting
- Use efficient aggregation for video inventory counts

### Filtering (Future Enhancement)

Potential future query parameters:

- `search`: Search by client name or company name
- `minInventory`: Filter clients with minimum video inventory count
- `hasCompany`: Filter clients with/without company names

---

## Usage Examples

### Basic Request

```javascript
// Fetch all clients (default: first 100, sorted by name)
const response = await fetch("/api/mobile/clients", {
  headers: {
    Authorization: `Bearer ${token}`,
    "X-Platform": "mobile",
  },
});

const { success, data, meta } = await response.json();
```

### Paginated Request

```javascript
// Fetch second page with 20 items per page
const response = await fetch("/api/mobile/clients?page=2&limit=20", {
  headers: {
    Authorization: `Bearer ${token}`,
    "X-Platform": "mobile",
  },
});
```

### Sorted Request

```javascript
// Fetch clients sorted by video inventory (descending)
const response = await fetch(
  "/api/mobile/clients?sortBy=videoInventory&sortOrder=desc",
  {
    headers: {
      Authorization: `Bearer ${token}`,
      "X-Platform": "mobile",
    },
  }
);
```

### React Native Example

```typescript
import { clientsApi } from "../services/api/clients";

const loadClients = async () => {
  try {
    const response = await clientsApi.getClients({
      page: 1,
      limit: 100,
      sortBy: "name",
      sortOrder: "asc",
    });

    if (response.success && response.data) {
      const clients = response.data;
      // Process clients array
      clients.forEach((client) => {
        console.log(
          `${client.name} - ${client.company || "No company"} - ${
            client.videoInventory
          } videos`
        );
      });
    }
  } catch (error) {
    console.error("Failed to load clients:", error);
  }
};
```

---

## Validation Rules

### Request Validation

- `page`: Must be a positive integer (≥ 1)
- `limit`: Must be between 1 and 100 (inclusive)
- `sortBy`: Must be one of: "name", "company", "videoInventory"
- `sortOrder`: Must be "asc" or "desc"

### Response Validation

- `id`: Required, non-empty string
- `name`: Required, non-empty string (after trim)
- `company`: Optional, string or null
- `videoInventory`: Required, integer ≥ 0

---

## Testing Checklist

- [ ] Fetch all clients (default pagination)
- [ ] Fetch clients with pagination (page 2, custom limit)
- [ ] Sort by name (ascending/descending)
- [ ] Sort by company (ascending/descending)
- [ ] Sort by video inventory (ascending/descending)
- [ ] Verify clients with company names are returned correctly
- [ ] Verify clients without company names (null) are handled
- [ ] Verify video inventory count is accurate
- [ ] Test authentication (401 for missing/invalid token)
- [ ] Test invalid query parameters (400 error)
- [ ] Test edge cases (empty results, single page, etc.)

---

## Changelog

### Version 1.0 (December 2024)

- Initial specification
- Basic GET endpoint with pagination and sorting
- Returns client name, company (optional), and video inventory count

---

## Related Documentation

- [API Architecture Documentation](./04_API_ARCHITECTURE_DOCUMENTATION.md)
- [Mobile App Development Plan](./01_MOBILE_APP_DEVELOPMENT_PLAN.md)
- [UI/UX Design Documentation](./03_UI_UX_DESIGN_DOCUMENTATION.md)
