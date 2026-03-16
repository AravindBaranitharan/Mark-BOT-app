# Client and Video Data Import Guide

This guide explains how to import client data and video/reel status information into the GOAT ERP system using CSV files.

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Client Data Import](#client-data-import)
3. [Video/Reel Status Import](#videoreel-status-import)
4. [Import Process](#import-process)
5. [Data Validation](#data-validation)
6. [Troubleshooting](#troubleshooting)

---

## Prerequisites

- **Access Level**: Director or Project Manager role required
- **File Format**: CSV (Comma-Separated Values)
- **Encoding**: UTF-8
- **Date Format**: `YYYY-MM-DD` or `YYYY-MM-DD HH:MM:SS`
- **Required Software**: Excel, Google Sheets, or any CSV editor

---

## Client Data Import

### CSV File: `client-import-template.csv`

Use this template to import client information into the system.

### Required Fields

| Column Name       | Required | Description                                            | Example                            |
| ----------------- | -------- | ------------------------------------------------------ | ---------------------------------- |
| `ClientName`      | ✅ Yes   | Full name of the client contact                        | John Smith                         |
| `Email`           | ✅ Yes   | Primary email address (must be unique)                 | john.smith@example.com             |
| `Company`         | No       | Company name                                           | Acme Corporation                   |
| `Phone`           | No       | Primary phone number                                   | +1-555-0123                        |
| `Address`         | No       | Full address                                           | 123 Main St, City, State 12345     |
| `Niche`           | No       | Industry or business niche                             | Technology, Healthcare, E-commerce |
| `TeamName`        | No       | Name of the team assigned (must exist)                 | Alpha, Delegates, Sentinals        |
| `ProjectType`     | No       | Invoice format: `1-month` or `3-months`                | 1-month                            |
| `BillingCycle`    | No       | Day of month for billing (e.g., "1st", "15th", "20th") | 20th                               |
| `OnboardingDate`  | No       | Contract start date (YYYY-MM-DD)                       | 2024-01-15                         |
| `IsActive`        | No       | Active status: `true` or `false` (default: true)       | true                               |
| `IsClosed`        | No       | Closed status: `true` or `false` (default: false)      | false                              |
| `InventoryVideos` | No       | Number of videos in inventory (default: 0)             | 12                                 |

### Points of Contact (POC) Fields

For multiple points of contact, use the following columns with numbered suffixes:

| Column Name        | Description                  | Example              |
| ------------------ | ---------------------------- | -------------------- |
| `POC1_Name`        | First point of contact name  | Jane Doe             |
| `POC1_Email`       | First POC email              | jane.doe@example.com |
| `POC1_Phone`       | First POC phone              | +1-555-0124          |
| `POC1_Designation` | First POC job title          | Marketing Manager    |
| `POC2_Name`        | Second point of contact name | Bob Johnson          |
| `POC2_Email`       | Second POC email             | bob.j@example.com    |
| `POC2_Phone`       | Second POC phone             | +1-555-0125          |
| `POC2_Designation` | Second POC job title         | Creative Director    |
| `POC3_Name`        | Third point of contact name  | (optional)           |
| `POC3_Email`       | Third POC email              | (optional)           |
| `POC3_Phone`       | Third POC phone              | (optional)           |
| `POC3_Designation` | Third POC job title          | (optional)           |

**Note**: You can add up to 3 POCs per client. Leave POC columns empty if not needed.

### Sample Client Data

```csv
ClientName,Email,Company,Phone,Address,Niche,TeamName,ProjectType,BillingCycle,OnboardingDate,IsActive,IsClosed,InventoryVideos,POC1_Name,POC1_Email,POC1_Phone,POC1_Designation,POC2_Name,POC2_Email,POC2_Phone,POC2_Designation
John Smith,john.smith@acme.com,Acme Corporation,+1-555-0123,"123 Main St, New York, NY 10001",Technology,Alpha,1-month,20th,2024-01-15,true,false,12,Jane Doe,jane.doe@acme.com,+1-555-0124,Marketing Manager,Bob Johnson,bob.j@acme.com,+1-555-0125,Creative Director
Sarah Williams,sarah.w@techstart.io,TechStart Inc,+1-555-0200,"456 Tech Ave, San Francisco, CA 94102",E-commerce,Delegates,3-months,1st,2024-02-01,true,false,8,Mike Chen,mike.c@techstart.io,+1-555-0201,Product Manager,,,,
David Brown,david.b@healthplus.com,HealthPlus Medical,+1-555-0300,"789 Health Blvd, Boston, MA 02101",Healthcare,Sentinals,1-month,15th,2024-03-10,true,false,15,Emily Davis,emily.d@healthplus.com,+1-555-0301,Operations Director,Tom Wilson,tom.w@healthplus.com,+1-555-0302,Marketing Lead
```

---

## Video/Reel Status Import

### CSV File: `reel-status-import-template.csv`

Use this template to import video/reel status and tracking information.

### Required Fields

| Column Name     | Required | Description                                          | Example                             |
| --------------- | -------- | ---------------------------------------------------- | ----------------------------------- |
| `ClientEmail`   | ✅ Yes   | Email of the client (must match existing client)     | john.smith@acme.com                 |
| `ShootDate`     | No       | Date of the shoot (YYYY-MM-DD)                       | 2024-01-20                          |
| `Topics`        | ✅ Yes   | Content topic/title                                  | "Product Launch Announcement"       |
| `WritersName`   | No       | Name of the script writer                            | Alice Writer                        |
| `VideoEditor`   | No       | Name of the video editor                             | Bob Editor                          |
| `VideoStatus`   | No       | Current video status                                 | Posted, Delivered, In Review, Draft |
| `CompletedDate` | No       | Date when video was completed (YYYY-MM-DD)           | 2024-01-25                          |
| `QC`            | No       | Quality control person name                          | Carol QC                            |
| `DeliveredDate` | No       | Date when video was delivered to client (YYYY-MM-DD) | 2024-01-28                          |
| `PostedBy`      | No       | Social media manager who posted the reel             | David Social                        |
| `PostedDate`    | No       | Date when reel was posted (YYYY-MM-DD)               | 2024-01-30                          |
| `Link`          | No       | Instagram/social media link                          | https://instagram.com/p/abc123      |

### Video Status Values

Use one of these standard values for `VideoStatus`:

- `Draft` - Initial draft created
- `In Review` - Under client review
- `Delivered` - Delivered to client
- `Posted` - Posted on social media
- `Archived` - Archived/completed

### Sample Reel Data

```csv
ClientEmail,ShootDate,Topics,WritersName,VideoEditor,VideoStatus,CompletedDate,QC,DeliveredDate,PostedBy,PostedDate,Link
john.smith@acme.com,2024-01-20,"Product Launch Announcement",Alice Writer,Bob Editor,Posted,2024-01-25,Carol QC,2024-01-28,David Social,2024-01-30,https://instagram.com/p/abc123
john.smith@acme.com,2024-02-15,"Customer Testimonial",Alice Writer,Bob Editor,Delivered,2024-02-20,Carol QC,2024-02-22,,,
sarah.w@techstart.io,2024-02-10,"How-to Tutorial",Frank Writer,Emma Editor,In Review,2024-02-18,Grace QC,2024-02-20,,,
david.b@healthplus.com,2024-03-05,"Service Overview",Henry Writer,Iris Editor,Posted,2024-03-10,Jack QC,2024-03-12,Kate Social,2024-03-15,https://instagram.com/p/xyz789
```

---

## Import Process

### Step 1: Prepare Your CSV Files

1. Download the template CSV files:

   - `client-import-template.csv`
   - `reel-status-import-template.csv`

2. Fill in your data following the format and examples provided.

3. **Important**:
   - Ensure all required fields are filled
   - Email addresses must be unique for clients
   - Client emails in reel import must match existing clients
   - Date formats must be `YYYY-MM-DD`
   - Team names must exist in the system

### Step 2: Validate Your Data

Before importing, check:

- ✅ No duplicate email addresses
- ✅ All required fields are filled
- ✅ Date formats are correct
- ✅ Team names exist in the system
- ✅ Client emails in reel import match existing clients
- ✅ No special characters that might break CSV parsing

### Step 3: Import via API (Recommended)

#### Option A: Using cURL

**Import Clients:**

```bash
curl -X POST http://localhost:3000/api/clients/import \
  -H "Content-Type: multipart/form-data" \
  -F "file=@client-import-template.csv" \
  -H "Authorization: Bearer YOUR_SESSION_TOKEN"
```

**Import Reels:**

```bash
curl -X POST http://localhost:3000/api/reels/import \
  -H "Content-Type: multipart/form-data" \
  -F "file=@reel-status-import-template.csv" \
  -H "Authorization: Bearer YOUR_SESSION_TOKEN"
```

#### Option B: Using the Admin Interface

1. Navigate to **Settings** → **Data Import**
2. Select **Import Clients** or **Import Reels**
3. Upload your CSV file
4. Review the preview
5. Click **Import**

### Step 4: Verify Import

After importing:

1. Check the **Clients** page to verify clients were imported
2. Check individual client pages to verify reel/video data
3. Review any error messages in the import log

---

## Data Validation

### Client Data Validation Rules

- **Email**: Must be unique, valid email format
- **ClientName**: Required, minimum 2 characters
- **TeamName**: Must match an existing team name (case-sensitive)
- **ProjectType**: Must be `1-month` or `3-months`
- **BillingCycle**: Should be a day of month (e.g., "1st", "15th", "20th")
- **OnboardingDate**: Must be valid date in `YYYY-MM-DD` format
- **IsActive**: Must be `true` or `false`
- **IsClosed**: Must be `true` or `false`
- **InventoryVideos**: Must be a non-negative integer

### Reel Data Validation Rules

- **ClientEmail**: Must match an existing client email
- **Topics**: Required, minimum 3 characters
- **ShootDate**: Must be valid date in `YYYY-MM-DD` format
- **VideoStatus**: Should be one of: Draft, In Review, Delivered, Posted, Archived
- **Dates**: All date fields must be in `YYYY-MM-DD` format
- **Link**: Should be a valid URL if provided

---

## Troubleshooting

### Common Issues

#### 1. "Email already exists" Error

**Problem**: A client with this email already exists in the system.
**Solution**:

- Use the update endpoint instead of import
- Or change the email address
- Or mark the existing client as inactive

#### 2. "Team not found" Error

**Problem**: The team name doesn't exist in the system.
**Solution**:

- Check team names in the Teams page
- Ensure exact match (case-sensitive)
- Create the team first if it doesn't exist

#### 3. "Client not found" Error (Reel Import)

**Problem**: Client email in reel import doesn't match any existing client.
**Solution**:

- Import clients first before importing reels
- Verify client email addresses match exactly
- Check for typos or extra spaces

#### 4. "Invalid date format" Error

**Problem**: Date is not in the correct format.
**Solution**:

- Use `YYYY-MM-DD` format (e.g., `2024-01-15`)
- For datetime, use `YYYY-MM-DD HH:MM:SS` (e.g., `2024-01-15 14:30:00`)

#### 5. CSV Parsing Errors

**Problem**: Special characters or formatting issues in CSV.
**Solution**:

- Ensure CSV is UTF-8 encoded
- Escape commas in text fields with quotes
- Remove special characters that might break parsing
- Use Excel's "Save As CSV UTF-8" option

### Getting Help

If you encounter issues:

1. Check the import log for detailed error messages
2. Verify your CSV format matches the template exactly
3. Test with a small sample (2-3 rows) first
4. Contact your system administrator

---

## Best Practices

1. **Backup First**: Always backup your data before bulk imports
2. **Test with Sample**: Import a small sample first to verify format
3. **Validate Data**: Use the validation rules above before importing
4. **Import Order**: Import clients before importing reels
5. **Review Results**: Always review imported data for accuracy
6. **Keep Templates**: Save your filled templates for future reference

---

## Template Files

Download the template CSV files:

- [Client Import Template](./templates/client-import-template.csv)
- [Reel Status Import Template](./templates/reel-status-import-template.csv)

---

**Last Updated**: 2024-01-15
**Version**: 1.0
