# WhatsApp Web Power Extension
## Complete Technical Blueprint — Version 1.0

**Project type:** Google Chrome Extension  
**Platform:** WhatsApp Web  
**Primary purpose:** Chat management, contact filtering, broadcast campaigns, data export, and JSON-based automated replies  
**Interface:** Chrome side panel + settings dashboard + WhatsApp Web integration  
**Recommended stack:** Chrome Manifest V3, TypeScript, React, Vite

---

## 1. Project Overview

Build a modular Chrome Extension that adds chat-management and automation tools alongside WhatsApp Web.

### Core modules

| # | Module | Purpose |
|---|---|---|
| 1 | Smart Chat Filters | Organize chats by category |
| 2 | Online Activity Filters | Filter by available online/last-seen information |
| 3 | Broadcast Message Designer | Prepare campaigns for selected recipients |
| 4 | Data Extractor | Export accessible contact/group information to XLSX/CSV |
| 5 | JSON Auto Reply Bot | Match incoming message keywords against an uploaded JSON knowledge base |

**Core principle:** Preserve WhatsApp Web's existing functionality where possible. Do not bypass privacy controls or present unsupported WhatsApp features as working.

---

## 2. Main UI/UX

The extension should provide a Chrome side panel with a search field, category filters, activity filters, and quick access to the three main tools.

### Conceptual layout

```text
┌───────────────────────────────────────────────────────────────┐
│ WHATSAPP POWER EXTENSION                         ⚙ SETTINGS  │
├───────────────────────────────────────────────────────────────┤
│ [🔍 Search contacts and chats..............................]  │
│                                                               │
│ [PERSONAL] [COMMERCIAL] [GROUPS] [PROMOTIONAL]                │
│ [UNSAVED]  [UNREAD]                                           │
│                                                               │
│ ─────────────── ACTIVITY FILTERS ──────────────────────────── │
│ [ONLINE NOW] [LAST 1 HOUR]                                    │
│ [NOT SEEN SINCE LAST WEEK]                                    │
│ [NOT SEEN MORE THAN LAST MONTH]                               │
├───────────────────────────────────────────────────────────────┤
│ Filtered chat list                                            │
│ • Contact/group name • unread count • available status        │
├───────────────────────────────────────────────────────────────┤
│ [📢 BROADCAST] [📥 DATA EXTRACTOR] [🤖 AUTO REPLY BOT]        │
└───────────────────────────────────────────────────────────────┘
```

The final UI must be responsive and tested against the current WhatsApp Web layout.

---

## 3. Module 01 — Smart Chat Filters

### 3.1 Personal

Show individual chats whose contact/chat display name **does not start with `DMF`**.

Rules:
- Match `DMF` case-insensitively.
- Exclude group chats.
- Recalculate classification when the displayed name changes.
- Example: `Rahul Sharma` is Personal; `DMF Transport` is not.

### 3.2 Commercial

Show individual chats whose display name starts with `DMF`.

```ts
function isCommercialChat(chatName: string): boolean {
  return /^DMF\b/i.test(chatName.trim());
}
```

Examples: `DMF Rahul`, `DMF Transport`, `DMF Customer 101`.

### 3.3 Groups

Show group chats. Display group name, available icon, unread count, last-message preview, and available group information. Community/group coverage depends on what WhatsApp Web exposes.

### 3.4 Promotional

Include chats that meet either condition:
1. A verified-business badge is detected.
2. The contact is identified as unsaved.

Do not confuse the verified-business badge with blue read receipts. Badge detection must be tested against the current interface.

### 3.5 Unsaved

Show individual contacts reliably identified as unsaved. Use explicit states:
- `SAVED`
- `UNSAVED`
- `UNKNOWN`

Do not guess when status cannot be determined.

### 3.6 Unread

Show chats with unread messages. Update when unread count changes and remove from this filter when unread count becomes zero.

### 3.7 Multiple categories

A chat can belong to more than one category. Category membership is independent; selecting a filter must not permanently change the chat's classification. Keep one canonical contact/chat record to avoid duplicate records.

---

## 4. Module 02 — Online Activity Filters

Provide these activity filters:

1. **Online Now** — contacts whose online status is currently visible and reliably detectable.
2. **Last 1 Hour** — contacts with a visible last-seen timestamp within the previous 60 minutes.
3. **Not Seen Since Last Week** — last seen at least 7 days ago.
4. **Not Seen More Than Last Month** — last seen at least 30 days ago.

| Condition | Expected handling |
|---|---|
| Online status visible | Eligible for Online Now |
| Last seen 30 minutes ago | Eligible for Last 1 Hour |
| Last seen 10 days ago | Eligible for Not Seen Since Last Week |
| Last seen 45 days ago | Eligible for both inactivity filters |
| Last seen hidden/unavailable | Mark activity as unknown |

Use consistent timestamp and timezone handling. Never bypass privacy settings or infer hidden activity.

---

## 5. Module 03 — Broadcast Message Designer

### 5.1 Entry point

Add a **Broadcast Message** button to the side panel. Clicking it opens a dedicated composer popup or full-size view.

### 5.2 Recipient selection

Allow selection of:
- Personal
- Commercial
- Groups
- Promotional
- Unsaved
- Unread
- Online Now
- Last 1 Hour
- Not Seen Since Last Week
- Not Seen More Than Last Month

Include:
- Select all / deselect all
- Matching-recipient count
- Preview recipients
- Manually add/remove recipients
- Unique-recipient count
- Duplicate and excluded-recipient summary

Group targeting and individual-contact targeting must remain separate. Selecting a group must not automatically treat all its members as individual recipients.

### 5.3 Message designer

Support a composer with:
- Text header
- Image/banner upload where supported
- Multi-line message body
- Emoji
- Supported personalization variables, such as `{{contact_name}}`
- Live preview
- Save/load templates

Example:

```text
Namaste {{contact_name}}!

Malwa Trolley Indore mein aapka swagat hai.

Dumper Body Manufacturing aur Repairing ke liye
hamari team se sampark karein.
```

If a contact name is unavailable, use a configured fallback.

### 5.4 Call-to-action buttons

Allow configuration of button label, type, and destination for:
- Website
- Call
- Link
- WhatsApp
- Enquiry

**Capability distinction:**
- WhatsApp Web sending may support text, links, and media but does not provide all the arbitrary interactive buttons available in approved business templates.
- The official WhatsApp Business Platform can support approved templates and interactive buttons subject to its current rules.

The UI must clearly indicate which sending method supports each feature. Never show an unsupported button as operational.

### 5.5 Campaign controls

Provide:
- Save template
- Preview recipients
- Send test message
- Schedule campaign
- Confirm before sending
- Pause/cancel where supported
- Configurable sending limits
- Duplicate prevention
- Campaign activity log
- Exclusion handling for blocked/opted-out recipients

For large-scale business messaging, evaluate the official WhatsApp Business Platform as the production sending route. Do not automate unsupported bulk operations to bypass platform restrictions.

### 5.6 Campaign states

```text
DRAFT → READY_FOR_REVIEW → CONFIRMED → SENDING
                                      ├─ PAUSED
                                      ├─ CANCELLED
                                      ├─ COMPLETED
                                      └─ FAILED
```

Store campaign ID, selected categories, recipients, template, sending method, timestamps, status, and error summary.

---

## 6. Module 04 — Data Extractor

### 6.1 Entry point

Add a **Data Extractor** button that opens a dedicated export dashboard.

### 6.2 Data sources

Where accessible and permitted, allow:
- Current group
- Community information
- Individual contacts
- Unsaved contacts
- Filtered contacts
- Selected categories
- Accessible group-member information

The availability of community membership and member phone numbers depends on WhatsApp Web's exposed data and privacy settings.

### 6.3 Preview fields

Possible fields, only when available:
- Contact name
- Mobile number
- Category
- Group name
- Verified-business-badge status
- Available activity status
- Export timestamp

Represent unavailable fields clearly instead of inventing values.

### 6.4 Export formats and controls

Formats:
- Excel `.xlsx`
- CSV `.csv`

Options:
- Select all / deselect all
- Export selected / export all available
- Remove duplicates
- Sort by name or number
- Category-wise worksheets
- Group-wise worksheets
- Custom filename
- Export summary

Example filename: `Malwa_Trolley_Contacts_2026-10-14.xlsx`

### 6.5 Duplicate handling

Use mobile number as the primary duplicate key when available. If a number is missing, mark the record for review rather than merging it based on a guess.

For a unique-contact export, a contact appearing in multiple groups may be represented once. For a group-wise export, preserve separate group associations.

Do not bypass privacy controls or extract hidden/restricted member details.

---

## 7. Module 05 — JSON Auto Reply Bot

### 7.1 Dashboard

The Auto Reply Bot dashboard must include:
- Master Bot ON/OFF
- Category checkboxes
- JSON file upload, validate, test, and replace controls
- Assigned file display
- Rule-management entry point
- Save settings
- Activity log

### 7.2 Category-based controls

Each category has an independent checkbox and may have its own JSON file.

| Category | Default | Example knowledge base |
|---|---|---|
| Personal | Off | None |
| Commercial (DMF) | Off until configured | `commercial.json` |
| Groups | Off | None |
| Promotional | Off | `promotional.json` |
| Unsaved | Off until configured | `unsaved.json` |
| Unread | Off | Optional shared file |

Users may assign one common JSON file to multiple categories or separate files to each category.

**Rule:** Only process incoming messages in explicitly enabled categories. Unknown categories default to no reply. The Master Bot OFF switch disables automatic sending.

### 7.3 Example JSON schema

```json
{
  "schema_version": 1,
  "bot_name": "Malwa Trolley Assistant",
  "language": "hinglish",
  "rules": [
    {
      "id": "quotation_001",
      "category": "commercial",
      "keywords": ["quotation", "rate", "price", "kitne ka"],
      "match_mode": "any",
      "reply": "Namaste! Aapko kis vehicle ke liye quotation chahiye? Kripya vehicle model aur body size batayein.",
      "priority": 10,
      "enabled": true
    },
    {
      "id": "repair_001",
      "category": "commercial",
      "keywords": ["repair", "accident", "body damage"],
      "match_mode": "any",
      "reply": "Namaste! Kripya vehicle ki photo aur model share karein, taaki hum repair requirement samajh sakein.",
      "priority": 20,
      "enabled": true
    }
  ],
  "fallback_reply": "Namaste! Aapki enquiry mil gayi hai. Hamari team aapse sampark karegi."
}
```

### 7.4 JSON validation

Validate:
- JSON syntax
- Required fields
- Unique rule IDs
- Valid categories
- Non-empty keywords
- Non-empty replies
- Supported matching modes
- Valid priorities
- Enabled/disabled states

If validation fails, show a helpful error and do not activate that knowledge base. Uploaded JSON is data only and must never be evaluated as executable code.

### 7.5 Keyword matching engine

Processing steps:
1. Detect an incoming message.
2. Normalize text.
3. Identify the chat and available category memberships.
4. Check the relevant category's enabled state.
5. Load the assigned knowledge base.
6. Match enabled rules.
7. Resolve multiple matches using priority and deterministic tie-breaking.
8. Check duplicate/loop guards and reply eligibility.
9. Send only through a supported, configured sending method.
10. Record the result.

Support:
- Exact/partial matching
- Case-insensitive matching
- Rule priorities
- Category-specific fallback
- Test mode
- Activity logs

Recommended default: maximum one automatic reply per incoming message. Ambiguous matches can require manual approval or use a configured fallback.

### 7.6 Category resolution

Category membership and reply eligibility are separate concepts. A chat may match multiple filters, but duplicate replies must be prevented.

`Unread` is a dynamic message-state filter, not a permanent contact identity. Define and test a deterministic category/rule selection policy when multiple categories are enabled.

### 7.7 Loop and spam prevention

Implement:
- Outgoing-message detection
- Message fingerprinting
- Recent-processing record
- Duplicate-message guard
- Per-chat cooldown
- Per-contact rate limit
- Manual pause
- Master kill switch

The bot must never recursively reply to its own outgoing messages.

### 7.8 Test mode

Users should be able to:
1. Upload a JSON file.
2. Choose a category.
3. Enter a sample message.
4. See the matched rule.
5. See the proposed reply and matching explanation.

Test mode must not send live messages.

---

## 8. Shared Module Integration

### 8.1 Shared contact/chat registry

Use a canonical registry shared by filters, broadcast selection, and data export.

Conceptual model:

```ts
interface ChatRecord {
  id: string;
  displayName: string;
  phoneNumber?: string;
  savedStatus: "SAVED" | "UNSAVED" | "UNKNOWN";
  verifiedBusinessStatus: "VERIFIED" | "NOT_VERIFIED" | "UNKNOWN";
  isGroup: boolean;
  categories: string[];
  lastSeenAt?: number;
  activityStatus: "ONLINE" | "OFFLINE" | "UNKNOWN";
  unreadCount: number;
  lastActivityAt?: number;
}
```

The fields must reflect only information actually available to the extension. Do not fabricate IDs, numbers, or statuses.

### 8.2 Internal events

Suggested event names:
- `CHAT_LIST_UPDATED`
- `MESSAGE_RECEIVED`
- `MESSAGE_READ`
- `CONTACT_UPDATED`
- `CATEGORY_UPDATED`
- `BROADCAST_STARTED`
- `BROADCAST_COMPLETED`
- `AUTO_REPLY_MATCHED`
- `AUTO_REPLY_SKIPPED`
- `DATA_EXPORT_COMPLETED`

Define typed payloads and validate messages crossing extension contexts.

### 8.3 Message-processing pipeline

```text
WhatsApp Web
    ↓
Message Detection
    ↓
Normalize Message
    ↓
Identify Chat
    ↓
Update Shared Registry
    ├── Update Filters
    ├── Update Unread Status
    ├── Update Available Activity Data
    └── Auto Reply Eligibility Check
            ↓
       Category Checkbox
            ↓
       JSON Rule Match
            ↓
       Duplicate/Loop Guard
            ↓
       Reply Decision
            ↓
       Activity Log
```

---

## 9. Technical Architecture

### Recommended stack

| Component | Technology |
|---|---|
| Extension | Chrome Manifest V3 |
| Language | TypeScript |
| UI | React |
| Styling | CSS Modules or Tailwind CSS |
| Build | Vite |
| Extension APIs | Chrome Extensions API |
| DOM integration | Content scripts |
| Background processing | Service worker |
| Settings | `chrome.storage.local` |
| Structured local data | IndexedDB |
| XLSX export | ExcelJS or a compatible library |
| CSV export | Safe CSV serializer |
| JSON validation | Ajv or equivalent |
| Tests | Vitest and Playwright where applicable |

### Suggested project structure

```text
whatsapp-power-extension/
├── public/
│   └── icons/
├── src/
│   ├── background/
│   │   └── service-worker.ts
│   ├── content/
│   │   ├── whatsapp-adapter.ts
│   │   ├── chat-observer.ts
│   │   ├── message-observer.ts
│   │   ├── contact-parser.ts
│   │   └── dom-selectors.ts
│   ├── sidepanel/
│   │   ├── App.tsx
│   │   ├── components/
│   │   ├── filters/
│   │   └── styles/
│   ├── modules/
│   │   ├── smart-filters/
│   │   ├── activity-filters/
│   │   ├── broadcast/
│   │   ├── data-extractor/
│   │   └── auto-reply/
│   ├── core/
│   │   ├── contact-registry.ts
│   │   ├── event-bus.ts
│   │   ├── message-pipeline.ts
│   │   └── permissions.ts
│   ├── storage/
│   │   ├── settings-store.ts
│   │   ├── indexed-db.ts
│   │   └── migration.ts
│   ├── utils/
│   │   ├── normalize-text.ts
│   │   ├── phone-utils.ts
│   │   ├── date-utils.ts
│   │   └── csv-export.ts
│   └── manifest.json
├── tests/
│   ├── unit/
│   ├── integration/
│   └── fixtures/
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

Adjust this structure only when there is a clear implementation reason.

---

## 10. Chrome Permissions

Request the minimum permissions required.

Potential permissions, depending on implementation:
- `storage`
- `sidePanel`
- `downloads`
- `alarms`
- `notifications`

Use a narrowly scoped WhatsApp Web host permission for content-script integration. Avoid broad `<all_urls>` permissions.

Reassess permissions when adding any external API or optional feature.

---

## 11. Storage and Data Retention

### Chrome storage
Use `chrome.storage.local` for:
- Master bot state
- Category settings
- Activity filter preferences
- JSON assignment metadata
- Broadcast templates
- UI preferences

### IndexedDB
Use IndexedDB for:
- Contact/chat registry
- Classification cache
- Message-processing fingerprints
- Auto-reply logs
- Campaign metadata
- Export-job metadata

Add:
- Configurable log retention
- Clear cached contact data
- Clear export metadata
- Reset extension data

Avoid storing full message histories unless a clearly defined feature requires it.

---

## 12. Security and Privacy

Required controls:
1. Validate JSON uploads.
2. Never execute uploaded JSON.
3. Avoid unsafe HTML injection.
4. Use safe text rendering for message content.
5. Never hard-code API credentials.
6. Keep exported files under user control.
7. Avoid unnecessary personal data in debug logs.
8. Provide explicit automation controls.
9. Provide stop/pause controls.
10. Provide a clear-data option.
11. Respect WhatsApp privacy settings and access restrictions.
12. Do not collect or export hidden/restricted information.

---

## 13. WhatsApp Web Compatibility Layer

WhatsApp Web's DOM can change. Isolate all WhatsApp-specific DOM access inside the adapter layer.

Responsibilities:
- Observe the visible chat list
- Read available chat labels
- Identify available unread indicators
- Detect visible verified-business indicators
- Identify the active conversation
- Detect accessible incoming messages
- Perform only supported interactions
- Report unknown/unsupported states

Reliability strategy:
- Stable selectors where possible
- Selector fallbacks
- Throttled `MutationObserver`
- SPA navigation handling
- Observer cleanup
- Error recovery
- Compatibility tests
- Unsupported-state warnings

DOM-based automation does not provide the same stability guarantees as an official API. Retest after WhatsApp Web changes.

---

## 14. Testing Plan

### Smart filters
- Uppercase/lowercase DMF prefix
- DMF at the start vs. in the middle
- Group exclusion from individual categories
- Unknown saved status
- Multiple category membership
- Unread-count changes

### Activity filters
- Online status available
- Last seen 30 minutes ago
- Last seen 7 days ago
- Last seen 30 days ago
- Hidden/missing timestamps
- Timezone and date-boundary handling

### Broadcast
- Empty recipient list
- Duplicate recipients
- Invalid template/link
- Unsupported button type
- Cancellation
- Partial failure
- Recipient preview accuracy

### Data extractor
- Empty and large datasets
- Duplicate mobile numbers
- Missing names/numbers
- CSV escaping
- XLSX generation
- Category-wise export
- Group association preservation

### Auto reply
- Valid/invalid JSON
- Multiple matching rules
- No matching keyword
- Disabled category/rule
- Duplicate incoming event
- Bot-generated outgoing message
- Manual approval
- Master OFF
- Invalid category assignment
- Test mode sends no live messages

---

## 15. Development Roadmap

| Phase | Work | Deliverable |
|---|---|---|
| 1 | Extension foundation and side panel | Working extension shell |
| 2 | WhatsApp adapter and smart filters | Functional category filters |
| 3 | Activity filters and registry updates | Activity filtering for available data |
| 4 | Data extractor | XLSX/CSV export |
| 5 | JSON validation, matching, test mode | Tested reply-decision engine |
| 6 | Supported reply sending adapter | Controlled reply integration |
| 7 | Broadcast templates and recipient preview | Campaign composer |
| 8 | Supported broadcast integration | Campaign logs and sending integration |
| 9 | Security and regression testing | Release candidate |

Recommended order: complete filters and export first, then the JSON rule engine, and only then work on messaging automation and broadcast integration.

---

## 16. Acceptance Criteria

### Smart filters
- Defined category rules work consistently.
- Classification refreshes when relevant visible data changes.
- Duplicate contact records are avoided.

### Activity filters
- Available timestamps are classified correctly.
- Hidden activity is not guessed.

### Broadcast
- Recipient preview is accurate.
- Templates can be saved and edited.
- Only supported sending features are enabled.
- Campaign logs are available.

### Data extractor
- Accessible records export to XLSX/CSV.
- Duplicate handling is predictable.
- Missing data is clearly represented.

### Auto reply
- JSON validates before activation.
- Category-level ON/OFF works.
- Matching rules select the expected response.
- Duplicate and loop prevention work.
- Test mode cannot send live messages.
- Master OFF disables automatic sending.

### Security
- Only required permissions are requested.
- Data remains under user control.
- Errors and unsupported states are reported clearly.

---

## 17. Cursor AI Master Development Prompt

Copy the following prompt into Cursor AI. Develop in phases rather than generating the whole project as one unreviewed code dump.

> You are a senior Chrome Extension engineer and TypeScript architect.
>
> Build a production-oriented Google Chrome Extension called **WhatsApp Power Extension** using Chrome Manifest V3, TypeScript, React, and Vite.
>
> ### Core modules
> 1. Smart Chat Filters
> 2. Online Activity Filters
> 3. Broadcast Message Designer
> 4. Data Extractor
> 5. JSON-Based Category-Aware Auto Reply Bot
>
> ### Architecture
> Use a background service worker, content script, WhatsApp Web adapter, React side panel, settings interface, contact registry, message-processing pipeline, IndexedDB storage, Chrome storage, and tests.
>
> Keep all WhatsApp-specific DOM access inside a dedicated adapter layer. Do not spread brittle selectors throughout the app.
>
> ### Smart filters
> - Personal: individual chats whose names do not start with DMF
> - Commercial: individual chats whose names start with DMF
> - Groups: group chats
> - Promotional: verified-business-badge chats OR unsaved contacts
> - Unsaved: contacts reliably identified as unsaved
> - Unread: chats with unread messages
>
> Match DMF case-insensitively. Allow multiple category memberships. Represent unknown classifications explicitly rather than guessing.
>
> ### Activity filters
> Implement Online Now, Last 1 Hour, Not Seen Since Last Week, and Not Seen More Than Last Month. Use only information legitimately available through WhatsApp Web. Treat hidden/unavailable activity as unknown.
>
> ### Broadcast designer
> Build category and recipient selection, separate group and individual targeting, recipient preview, duplicate removal, message/media fields, link and CTA configuration, template save/load, test workflow, campaign confirmation, logs, and pause/cancel controls where supported.
>
> Separate WhatsApp Web capabilities from official WhatsApp Business Platform capabilities. Never display unsupported features as operational. Use a sending-adapter interface so the implementation can be changed independently of the UI.
>
> ### Data extractor
> Export accessible data to XLSX and CSV. Support current-group data, accessible community information, individual contacts, unsaved contacts, filtered contacts, and selected categories. Include configurable fields, duplicate handling, sorting, preview, category/group worksheets, and export summaries. Do not bypass privacy controls or extract hidden information.
>
> ### JSON auto reply
> Support JSON upload, schema validation, category-specific file assignment, shared files, keyword matching, exact/partial matching, case-insensitive matching, priorities, enabled/disabled rules, category-specific fallback, test mode, logs, duplicate prevention, outgoing-message loop prevention, per-chat cooldown, per-contact rate limits, manual approval, and a master ON/OFF switch.
>
> Process only incoming messages in explicitly enabled categories. Unknown/disabled categories default to no reply. Invalid JSON disables that knowledge base. Never execute uploaded JSON. Test mode must not send live messages.
>
> ### Security
> Request minimum Chrome permissions. Avoid broad host permissions. Validate imported data. Render user messages safely. Keep credentials out of source code. Provide configurable log retention and a clear-data option.
>
> ### Testing
> Write unit tests for DMF classification, category membership, activity thresholds, duplicate detection, JSON validation, keyword matching, rule priority, category gating, reply-loop prevention, CSV escaping, and export mapping. Add integration tests for the processing pipeline and UI state.
>
> Do not claim WhatsApp Web compatibility without testing the current interface. Do not fabricate selectors, API capabilities, or test results.
>
> ### Phased workflow
> **Phase 1:** Inspect the repository, preserve existing functionality, and create the extension foundation, manifest, build configuration, React side panel, settings page, and typed models.
>
> **Phase 2:** Implement the WhatsApp adapter and smart filters.
>
> **Phase 3:** Implement activity filters and registry updates.
>
> **Phase 4:** Implement XLSX/CSV export.
>
> **Phase 5:** Implement JSON validation, matching, test mode, and category-based reply decisions.
>
> **Phase 6:** Implement supported messaging adapters.
>
> **Phase 7:** Implement broadcast templates, recipient previews, campaign states, and supported sending integrations.
>
> **Phase 8:** Run tests, review security, document limitations, and prepare a build.
>
> For each phase, explain the plan, modify the necessary files, run checks/tests, fix errors, summarize completed work and limitations, and wait for approval before starting the next major phase.
>
> Start with Phase 1.

---

## 18. Final Recommendation

Build the extension in three layers:

### Layer 1 — Chat Intelligence
- Categories
- Search
- Activity filters
- Contact registry

### Layer 2 — Automation
- JSON auto reply
- Rule engine
- Test mode
- Activity logs

### Layer 3 — Campaigns and Data
- Broadcast designer
- Recipient selection
- Excel/CSV export
- Campaign management

If integration with `crm.malwatrolley.com` is planned later, include an optional CRM connector interface from the beginning. This will make future integration easier without redesigning the whole extension.

**Implementation note:** Verify current WhatsApp Web behavior, applicable platform policies, and supported official Business Platform features before enabling live messaging or bulk campaigns.
