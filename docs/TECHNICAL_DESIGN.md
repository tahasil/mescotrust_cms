# Technical Design Document

Low-level reference for **data models**, **API endpoints**, and **database** usage in the MESCO Trust CMS. For high-level API usage and conventions, see [API.md](./API.md).

---

## 1. Database

- **Engine:** MongoDB
- **Driver / ODM:** Mongoose
- **Connection:** Cached singleton via `lib/db.js`; `connectDB()` used in API routes and server code. URI from `MONGODB_URI` (validated by `lib/env.js`).
- **Collections:** One collection per model (Mongoose default, e.g. `pages`, `blogs`, `users`, or the name set in the schema).

---

## 2. Data Models (Mongoose Schemas)

All models live under `models/`. Each exports a Mongoose model (reused via `mongoose.models` when present).

### 2.1 Page

**File:** `models/Page.js`  
**Collection:** `pages`

| Field       | Type     | Required | Description |
|------------|----------|----------|-------------|
| title      | String   | yes      | Page title |
| slug       | String   | yes      | Unique, lowercase URL slug |
| status     | String   | no       | `"draft"` \| `"published"` (default: `"draft"`) |
| layout     | [Block]  | no       | Array of layout blocks (see Layout block schema below) |
| meta       | Object   | no       | `metaTitle`, `metaDescription` |
| locale     | String   | no       | Default `"en"`, indexed |
| createdBy  | String   | no       | User identifier |
| updatedBy  | String   | no       | User identifier |
| createdAt  | Date     | auto     | Timestamps |
| updatedAt  | Date     | auto     | Timestamps |

**Indexes:** `{ status: 1 }`

**Layout block (embedded, no `_id`):**

| Field           | Type    | Description |
|----------------|---------|-------------|
| instanceId     | String  | Unique block instance ID |
| componentId    | Mixed   | ObjectId (Component ref) or string (site component ID e.g. `"HeroBanner"`) |
| baseComponent  | String  | Component key in renderer (e.g. `"Paragraph"`, `"Section"`) |
| props          | Mixed   | Instance props (validated against component propsSchema) |
| order          | Number  | Sort order (default 0) |

---

### 2.2 Component

**File:** `models/Component.js`  
**Collection:** `components`

Reusable block definitions used in the page builder (paragraph, heading, section, etc.).

| Field         | Type    | Required | Description |
|--------------|---------|----------|-------------|
| name         | String  | yes      | Internal name |
| displayName  | String  | no       | Label in UI |
| type         | String  | no       | `"system"` \| `"custom"` (default: `"custom"`) |
| category     | String  | no       | Grouping in picker |
| baseComponent| String  | yes      | Key in COMPONENT_MAP (e.g. `"Paragraph"`, `"Section"`) |
| propsSchema  | Mixed   | no       | Array of field descriptors (see API.md Component Props Schema) |
| defaultProps | Mixed   | no       | Default props for new instances |
| layout       | Mixed   | no       | Optional visual-editor layout (same shape as page layout) |
| container    | String  | no       | `"container"` \| `"container-fluid"` (default: `"container"`) |
| active       | Boolean | no       | Default true |
| createdAt    | Date    | auto     | Timestamps |
| updatedAt    | Date    | auto     | Timestamps |

**Indexes:** `{ baseComponent: 1 }`

---

### 2.3 SiteComponentMeta

**File:** `models/SiteComponentMeta.js`  
**Collection:** `sitecomponentmetas`

Metadata for site-level components (Header, Footer, HomeHero, etc.). Component IDs are also listed in `lib/siteComponentRegistry.js` (`SITE_COMPONENT_IDS`).

| Field       | Type   | Required | Description |
|------------|--------|----------|-------------|
| componentId| String | yes      | Unique; matches component file name (e.g. `Header`, `Footer`) |
| displayName| String | no       | Label in admin |
| global     | Boolean| no       | If true, rendered on every page (e.g. header/footer) |
| order      | Number | no       | Render order (lower = first) |
| position   | String | no       | `"before"` \| `"after"` (above/below main content) |
| enabled    | Boolean| no       | If false, hidden from “Add Component” and lists |
| createdAt  | Date   | auto     | Timestamps |
| updatedAt  | Date   | auto     | Timestamps |

**Indexes:** `{ global: 1, position: 1, order: 1 }`

**Where `sitecomponentmetas` is used:**
- **Admin:** `GET/POST /api/admin/site-components` (list/create), `GET/PUT/DELETE /api/admin/site-components/[id]` (get/update/delete meta and files).
- **Public API:** `GET /api/public/site-components` returns `{ before, after }` from this collection (global components in render order).
- **Server (SSR):** `lib/layoutData.js` → `getLayoutData()` reads `SiteComponentMeta` for `globalBefore` / `globalAfter`; the public layout uses this to render global components (no client-side call to the public API).

### 2.3.1 Appearance

**File:** `models/Appearance.js`
**Collection:** `appearance`

Independent public-shell configuration. Initial records use `moduleKey: "header"` and `moduleKey: "footer"`; the schema supports future modules without changing the collection shape.

| Field | Type | Notes |
|---|---|---|
| `moduleKey` | String | Unique lowercase module identifier |
| `displayName` | String | Admin-facing name |
| `template` | String | Active design template (`appearance-default`) |
| `defaultProps` | Mixed | Module-owned content and styling settings |
| `layout` | Mixed | Reserved visual-layout data for future Appearance modules |
| `active` | Boolean | Enables the module in the public shell |
| `publishedAt` | Date | Last successful save/publish time |

The collection is lazily initialized by `lib/appearance.js`. Appearance records never read from or write to legacy Header/Footer documents in the `components` collection.

Appearance editor forms live in `components/appearance/AppearanceHeaderEditForm.js` and `AppearanceFooterEditForm.js`. They replace legacy Header/Footer drawer schemas only for the Appearance routes. The desktop Header retains the public search contract (`GET /api/public/search?q=...`) and the responsive legacy Header remains active at widths up to 992px. Header navigation is resolved from the selected `Menu` document so menu content and `openInNewTab` targets remain owned by the Menus module.

---

### 2.4 User

**File:** `models/User.js`  
**Collection:** `users`

| Field     | Type   | Required | Description |
|----------|--------|----------|-------------|
| name     | String | yes      | Display name |
| email    | String | yes      | Unique, lowercase |
| password | String | yes      | Hashed; `select: false` by default |
| role     | String | no       | Display name for the assigned system or custom role |
| roleKey  | String | no       | Stable key referencing `AdminRole.key` |
| permissionVersion | Number | no | Increments when effective role permissions change |
| sessionVersion | Number | no | Increments when active JWT sessions must be invalidated |
| status   | String | no       | `"active"` \| `"inactive"` (default: `"active"`) |
| createdAt| Date   | auto     | Timestamps |
| updatedAt| Date   | auto     | Timestamps |

---

### 2.4.1 RBAC models

- `models/AdminRole.js` (`adminroles`): system/custom roles, priority, active/system flags, catalog version, and safe-delete metadata.
- `models/Permission.js` (`permissions`): generated module/action catalog with active and protected flags.
- `models/RolePermission.js` (`rolepermissions`): unique role-to-permission mappings with safe-delete metadata.
- `models/PermissionAuditLog.js` (`permissionauditlogs`): role create/update/delete audit records.

The catalog and page/API/menu mappings are defined in `lib/rbac/catalog.js`. `lib/rbac/bootstrap.js` synchronizes the catalog and legacy users without changing content schemas.

---

### 2.5 Blog

**File:** `models/Blog.js`  
**Collection:** `blogs`

| Field        | Type     | Required | Description |
|-------------|----------|----------|-------------|
| title       | String   | yes      | Post title |
| slug        | String   | yes      | Unique, lowercase URL slug |
| content     | String   | no       | Body (e.g. HTML/markdown) |
| excerpt     | String   | no       | Short summary |
| featuredImage| String  | no       | Image URL |
| author      | String   | no       | Author name |
| status      | String   | no       | `"draft"` \| `"published"` (default: `"draft"`) |
| publishedAt | Date     | no       | Publication time |
| category    | ObjectId | no       | Ref `BlogCategory` |
| tags        | [String] | no       | Tag strings |
| meta        | Object   | no       | `metaTitle`, `metaDescription` |
| locale      | String   | no       | Default `"en"`, indexed |
| createdBy   | String   | no       | User identifier |
| updatedBy   | String   | no       | User identifier |
| createdAt   | Date     | auto     | Timestamps |
| updatedAt   | Date     | auto     | Timestamps |

**Indexes:** `{ status: 1 }`, `{ publishedAt: -1 }`

---

### 2.6 BlogCategory

**File:** `models/BlogCategory.js`  
**Collection:** `blogcategories`

| Field       | Type   | Required | Description |
|------------|--------|----------|-------------|
| name       | String | yes      | Category name |
| slug       | String | yes      | Unique, lowercase slug |
| description| String | no       | Optional description |
| order      | Number | no       | Sort order (default 0) |
| createdAt  | Date   | auto     | Timestamps |
| updatedAt  | Date   | auto     | Timestamps |

**Indexes:** `{ order: 1 }`

---

### 2.7 Menu

**File:** `models/Menu.js`  
**Collection:** `menus`

| Field   | Type        | Required | Description |
|--------|-------------|----------|-------------|
| name   | String      | yes      | Unique menu name (e.g. `header`, `footer`) |
| items  | [MenuItem]  | no       | Nested menu items (recursive) |
| locale | String      | no       | Default `"en"` |
| createdAt | Date     | auto     | Timestamps |
| updatedAt | Date     | auto     | Timestamps |

**MenuItem (embedded, with `_id`):**

| Field         | Type    | Description |
|--------------|---------|-------------|
| label        | String  | Link text |
| url          | String  | URL or path |
| order        | Number  | Sort order (default 0) |
| openInNewTab | Boolean | Default false |
| type         | String  | `"custom_link"` \| `"page"` |
| pageSlug     | String  | For type `"page"` |
| children     | [MenuItem] | Nested items (recursive) |

---

### 2.8 Media

**File:** `models/Media.js`  
**Collection:** `media`

| Field | Type | Required | Description |
|------------|--------|----------|-------------|
| filename / fileName | String | yes | Stored filename (legacy + normalized) |
| originalName | String | yes | Original upload name |
| mimeType | String | yes | MIME type |
| size | Number | yes | Final stored original-format file size in bytes |
| originalSize | Number | yes | Source upload file size in bytes |
| optimizedSize | Number | no | Best optimized variant size |
| savingsPercentage | Number | no | Optimization savings percentage |
| url | String | yes | Current default original-format URL |
| publicUrl | String | no | Stable media URL (`/media/:id`) |
| originalUrl | String | no | Original upload URL |
| webpUrl | String | no | WebP URL |
| avifUrl | String | no | AVIF URL |
| generatedSizes | Object | no | Variant map for new writes is single-key `original` (`jpgUrl`, `webpUrl`, `avifUrl`) |
| alt / altText | String | no | Alt text (legacy + normalized) |
| width / height | Number | no | Final output dimensions (same as `finalWidth`/`finalHeight`) |
| originalWidth / originalHeight | Number | no | Source raster image dimensions before crop/resize |
| cropX / cropY / cropWidth / cropHeight | Number | no | Confirmed crop rectangle in source-image pixels |
| finalWidth / finalHeight | Number | no | Final persisted output dimensions after crop/resize |
| storageProvider | String | no | `local` (active) or future provider |
| storageKey | String | no | Provider file key/path |
| status | String | no | `processing` \| `ready` \| `failed` |
| usedIn | Array | no | Where-used references (`blog`, `event`, `page`, etc.) |
| uploadedBy / createdBy / updatedBy | String | no | Audit fields |
| createdAt | Date | auto | Timestamps |
| updatedAt | Date | auto | Timestamps |

**Indexes:** `{ createdAt: -1 }`, `{ status: 1 }`, `{ "usedIn.refId": 1, "usedIn.type": 1 }`, text index on `title`, `fileName`, `altText`

Raster processing note:
- JPG derivatives are generated with deterministic alpha flattening on white (`#ffffff`) when the source has transparency.

### 2.8.1 MediaSettings

**File:** `models/MediaSettings.js`  
**Collection:** `mediasettings`

Single settings document keyed by `settingsKey: "default"`.

| Field | Type | Description |
|------|------|-------------|
| compressionMode | String | `lossless` \| `glossy` \| `lossy` |
| quality | Number | Quality value (40-100) |
| enableWebP | Boolean | Generate WebP variants |
| enableAVIF | Boolean | Generate AVIF variants |
| enableLazyLoad | Boolean | Frontend lazy loading toggle |
| cropMode | String | `none` \| `cover` \| `contain` |
| webpEffort | Number | WebP encoding effort |
| avifEffort | Number | AVIF encoding effort |
| maxUploadMB | Number | Max upload size in MB |

### 2.8.2 MediaJob

**File:** `models/MediaJob.js`  
**Collection:** `mediajobs`

Tracks background bulk optimization jobs.

| Field | Type | Description |
|------|------|-------------|
| jobType | String | `bulk_optimize` \| `convert_formats` |
| status | String | `queued` \| `running` \| `completed` \| `failed` \| `cancelled` |
| total / processed | Number | Progress counters |
| success / failed / skipped | Number | Result counters |
| errors | Array | Last errors (`mediaId`, `reason`) |
| startedAt / endedAt | Date | Job lifecycle timestamps |
| createdBy | String | Actor |
| createdAt / updatedAt | Date | Timestamps |

---

### 2.9 ContactSubmission

**File:** `models/ContactSubmission.js`
**Collection:** `contactsubmissions`

| Field     | Type   | Required | Description |
|----------|--------|----------|-------------|
| payload  | Object | yes      | `name` (req), `email` (req), `phone`, `subject`, `message` (req) |
| page     | String | no       | Source page |
| source   | String | no       | Source identifier |
| isRead   | Boolean| no       | Default false (admin read state) |
| createdAt| Date   | auto     | Timestamps |
| updatedAt| Date   | auto     | Timestamps |

---

### 2.11 DonateNowSubmission and Donation

**Files:** `models/DonateNowSubmission.js`, `models/Donation.js`
**Collections:** `donate_now_submissions`, `donations`

Every donation from the Donate page is a `DonateNowSubmission`: that's what Admin > Donations, receipts, exports and My Donations read. `Donation` is the earlier model; nothing in the site uses it any more. The fields below are common to both. `DonateNowSubmission` also has:

- `schemes[]`: one line per scheme, each with its own `category` (Zakat, Non-Zakat, Interest Money, Other), quantity and subtotal. `donationCategory` joins them, e.g. "Zakat + Non-Zakat". Read them through `lib/donations/categoryBreakdown.js`
- `receiptNumber`, `receiptIssuedAt` and `receiptEmail` (see the receipt sections in [API.md](./API.md))
- `completedAt`, `isDeleted`

| Field          | Type   | Required | Description |
|---------------|--------|----------|-------------|
| orderId       | String | yes      | Unique order ID (generated: `DON_<timestamp>_<random>`) |
| amount        | Number | yes      | Donation amount in INR |
| currency      | String | no       | Default `"INR"` |
| purpose       | String | no       | Purpose of donation (from dropdown) |
| zakat         | String | no       | `"Yes"` \| `"No"` |
| note          | String | no       | Donor's note |
| donor         | Object | yes      | Donor details (see below) |
| payment       | Object | no       | Payment gateway response (see below) |
| status        | String | no       | `"pending"` \| `"success"` \| `"failed"` \| `"cancelled"` (`"aborted"` is retained for legacy records) |
| createdAt     | Date   | auto     | Timestamps |
| updatedAt     | Date   | auto     | Timestamps |

**donor (embedded):**

| Field    | Type   | Required | Description |
|---------|--------|----------|-------------|
| name    | String | yes      | Full name |
| email   | String | yes      | Email address |
| mobile  | String | yes      | Mobile number |
| pan     | String | no       | PAN number. Mandatory for donations of ₹50,000 or more, enforced in `/api/payment/initiate` |
| address | String | no       | Address |
| city    | String | no       | City |
| state   | String | no       | State |
| country | String | no       | Country |
| pincode | String | no       | Pincode |

**payment (embedded):**

| Field       | Type   | Description |
|------------|--------|-------------|
| gateway | String | `CCAvenue` or `Razorpay` |
| gatewayOrderId | String | Gateway-side order reference (Razorpay order id; our orderId for CCAvenue) |
| trackingId | String | CCAvenue tracking ID (Razorpay payment id) |
| transactionId / paymentId | String | Normalized transaction/payment identifiers (CCAvenue tracking ID fallback) |
| bankRefNo  | String | Bank reference number |
| paymentMode| String | Card/NetBanking/Wallet/UPI |
| cardName   | String | Card type (VISA/MC etc.) |
| statusCode | String | CCAvenue status code |
| statusMsg  | String | CCAvenue status message |
| verificationStatus | String | Callback reconciliation result (`pending`, `verified`, `mismatch`, `invalid`) |

**Indexes:** `{ orderId: 1 }`, `{ status: 1 }`, `{ "donor.email": 1 }`, `{ createdAt: -1 }`

### 2.11.1 DonorHistoryOtp

**File:** `models/DonorHistoryOtp.js`
**Collection:** `donor_history_otps`

One-time donor email codes, for the public donation history page (UAT DON-05) and the Donate form's existing donor check. One row per code sent.

| Field         | Type   | Required | Description |
|---------------|--------|----------|-------------|
| challengeId   | String | yes      | Random 32-hex id returned to the browser; unique |
| email         | String | yes      | Donor email the code was sent to (lowercase) |
| purpose       | String | no       | `donor-history` (default) or `donate-form`; the code works for nothing else |
| codeHash      | String | yes      | HMAC of `challengeId` + code; the plain code is never stored |
| expiresAt     | Date   | yes      | Code stops working (10 minutes) |
| attempts      | Number | no       | Verify attempts so far; locked at 5 |
| consumedAt    | Date   | no       | Set when the code is used successfully |
| invalidatedAt | Date   | no       | Set when a newer code is sent for the same email |
| purgeAt       | Date   | yes      | TTL: MongoDB deletes the row (1 hour, kept for the hourly send cap) |

**Indexes:** `{ challengeId: 1 }` unique, `{ email: 1, createdAt: -1 }`, `{ purgeAt: 1 }` TTL (`expireAfterSeconds: 0`)

---

### 2.12 Other models

The fields are in the files; AGENTS.md section 4 says how the less obvious ones behave.

| Models | What they hold |
|--------|----------------|
| `BlogComment` | Comments on posts, with approval status |
| `Event`, `EventRegistration` | Events, and registrations and RSVP replies |
| `CareerSubmission`, `InternshipSubmission` | Applications. `resume` is the address of a private file |
| `VolunteersFeedbackSubmission` | Volunteers feedback |
| `Subscriber` | Newsletter list: `email`, `status`, `source` |
| `Form`, `FormSubmission`, `SubmissionFile`, `FormCounter` | Form Builder forms, answers, uploaded files, and the counter behind `FORM_###` |
| `ReceiptCounter`, `DonationReceiptSettings`, `DonorProfile` | Receipt numbers per year, receipt wording, a donor's own details |
| `AlumniProfile`, `AlumniPost`, `AlumniReply`, `AlumniSettings`, `AlumniOtp` | Alumni portal |
| `Team`, `Gallery`, `Faq`, `Testimonial`, `TestimonialItem` | Content shown through shortcodes |
| `Popup` | Pop-ups |
| `PageSlugRedirect` | Old addresses of pages, posts and events: `from`, `to`, `reason` |
| `PdfSearchIndex` | Text taken from annual report PDFs for the search |
| `SiteFileSetting` | Sitemap and robots.txt |
| `PushSubscription`, `PushNotification`, `PushNotificationSettings` | Browser notifications |
| `ChatbotSettings`, `FaqNode`, `ChatbotConversation`, `ChatbotMessage`, `ChatbotEvent` | Chat: settings, topics, conversations, usage |
| `SocialWallSettings`, `SocialWallPlatformConfig`, `SocialMediaPlatformConfig`, `SocialWallPost`, `SocialWallFetchLog`, `SocialWallConfigAudit` | Social wall. Platform keys are stored encrypted |

---

### 2.10 ThemeConfig

**File:** `models/ThemeConfig.js`  
**Collection:** `themeconfigs`

Single-document (or keyed) theme; typically queried by `themeKey: "default"`.

**Sections:**

- **Identity:** `themeKey`, `siteTitle`, `tagline`, `logoType`, `logoLightUrl`, `logoMobileUrl`, `logoDarkUrl`, `logoImageUrl`, `faviconUrl`, `footerCopyrightText`
- **Colors:** `primaryColor`, `secondaryColor`, `bodyBackground`, `sectionBackground`, `cardBackground`, `headerBackground`, `footerBackground`, `headingColor`, `paragraphColor`, `linkColor`, `hoverColor`, `mutedTextColor`, `borderColor`, `dividerColor`, `inputBorderColor`, `colors[]` (name/value), `themePalette` (Mixed)
- **Typography:** `headingFont`, `bodyFont`, `buttonFont`, `baseFontSize`, `h1Size`–`h6Size`, `lineHeight`, `letterSpacing`, font weights, `googleFonts[]` (family + weights), `customFontUrl`; legacy: `fontFamily`, `fontSize`, `headingFontFamily`, etc.
- **Border/Shadow:** `buttonRadius`, `cardRadius`, `inputRadius`, `cardShadow`, `buttonShadow`
- **Header:** `headerLayout` (default/center/split), `headerSticky`, `headerTransparent`, volunteer/donate labels and hrefs, icon URLs, color keys, `megaMenu`, `dropdownStyle`, `mobileMenuStyle`
- **Footer:** `footerLogoUrl`, address/email/phone, column links, `footerBgColorKey`, `footerBackgroundImageUrl`, `footerTextColorKey`, `footerCopyrightBarColorKey`, `footerColumnsCount`, `footerLayoutStyle`, `footerSocialIcons`
- **Hero/Hero banner:** `heroBanner*`, `homeHeroSlides[]` (bgImageUrl, title, description, buttonText, buttonLink, showButton), `homeHeroSlider*`, `homeHeroBackgroundContainer`, `homeHeroContentContainer`
- **Marquee:** `marqueeTitle`, `marqueeItems[]` (url, alt)
- **Subscribe:** finale heading/accent, primary and secondary CTA links/targets, newsletter label/input/button text, semantic theme-color keys, and standard shared Manage Section settings. No separate Subscribe-specific background-image fields are used.
- **Buttons:** `buttonBackground`, `buttonTextColor`, `buttonHoverBackground`, `buttonHoverTextColor`, `buttonPadding`
- **Component styles:** `cardStyle`, `alertStyle`, `badgeStyle`, `tableStyle`, `formStyle`, `inputStyle` (enum values)
- **Responsive:** `mobileFontSize`, `mobileSectionSpacing`, `hideSectionOnMobile`
- **Blog theme:** `blogLayout`, `blogSidebarPosition`, `blogFeaturedImageRatio`, `blogMetaStyle`
- **Advanced:** `customCss`, `customJs`, `headScripts`, `footerScripts`, `googleAnalyticsId`
- **Layout/locale:** `layoutWidth`, `defaultLocale`, `direction` (ltr/rtl)

All fields have defaults in the schema; full field list is in `models/ThemeConfig.js`.

---

## 3. API Endpoints

All routes, with their permissions, are in [API.md](./API.md). `npm run test:documentation` fails when a route is missing there. Every admin route calls `requireAuth`; NextAuth answers under `/api/auth/*`.

---

## 4. Donation Payment Flow (CCAvenue / Razorpay)

Two gateways are supported. `PAYMENT_GATEWAY` selects which one collects new
donations; the other stays dormant. Both callback routes remain mounted so
in-flight orders created before a switch still reconcile correctly.

### 4.1 Environment Variables

```bash
PAYMENT_GATEWAY=ccavenue     # ccavenue (default) | razorpay

# CCAvenue (used when PAYMENT_GATEWAY=ccavenue)
CCAVENUE_MERCHANT_ID=        # From CCAvenue M.A.R.S → Settings → API Keys
CCAVENUE_ACCESS_CODE=        # Uppercase alphanumeric
CCAVENUE_WORKING_KEY=        # Uppercase alphanumeric (for AES encryption)
CCAVENUE_GATEWAY_URL=https://test.ccavenue.com/transaction/transaction.do  # Test
# CCAVENUE_GATEWAY_URL=https://secure.ccavenue.com/transaction/transaction.do  # Production

# Razorpay (used when PAYMENT_GATEWAY=razorpay)
RAZORPAY_KEY_ID=             # rzp_test_... / rzp_live_...
RAZORPAY_KEY_SECRET=         # Razorpay Dashboard -> Account & Settings -> API Keys
# RAZORPAY_API_KEY / RAZORPAY_API_SECRET are accepted as aliases
```

### 4.2 CCAvenue Payment Flow

```
1. USER FILLS FORM (DonateNow site component)
   ├─ Chooses Zakat or Non-Zakat, then schemes and quantities (or Other Amount)
   ├─ Fills donor details (name, email, mobile, address; PAN from ₹50,000)
   └─ Clicks "Donate Now"

2. INITIATE (POST /api/payment/initiate)
   ├─ Checks the donor's details, each line's type and price (lib/donations/donationRequest.js),
   │  and which schemes can take Zakat on the published page
   ├─ Generates unique orderId: DON_<timestamp>_<random>
   ├─ Saves a DonateNowSubmission with status: "pending"
   ├─ Builds CCAvenue request string (key=value pairs joined by &)
   ├─ Encrypts request using AES-128-CBC with MD5(working_key) as key
   └─ Returns { encRequest, accessCode, gatewayUrl } to frontend

3. REDIRECT TO CCAVENUE (Frontend)
   ├─ Creates hidden <form> with encRequest + access_code
   ├─ form.action = CCAVENUE_GATEWAY_URL (command=initiateTransaction)
   ├─ Auto-submits form → user lands on CCAvenue payment page
   └─ User completes payment (card/netbanking/wallet/UPI)

4. CALLBACK (POST /api/payment/callback)
   ├─ CCAvenue POSTs encrypted response (encResp)
   ├─ Decrypt response using AES-128-CBC with same working_key
   ├─ Parse key=value pairs from decrypted string
   ├─ Extract: order_id, order_status, tracking_id, bank_ref_no, payment_mode
   ├─ Find the donation by orderId, save through lib/donations/callbackSave.js:
   │   ├─ Reconcile order ID, amount, currency and merchant before accepting success
   │   ├─ status: "success" | "failed" | "cancelled"
   │   └─ payment: gateway IDs, bank reference, mode, status and verification audit fields
   └─ Redirect user back to /donate-now with the verified result

5. QR CODE OPTION ("Donate Now with QR")
   ├─ Shows UPI QR code image (uploaded via Media Library, URL in drawer)
   └─ User scans QR → pays via UPI app (manual reconciliation)
```

### 4.3 Razorpay Payment Flow

```
1. USER FILLS FORM (same DonateNow site component and validation)

2. INITIATE (POST /api/payment/initiate)
   - Same validation, orderId and pending record as CCAvenue
   - Creates a Razorpay order (POST https://api.razorpay.com/v1/orders)
     amount in paise, receipt = our orderId, donation details as notes
   - Stores the Razorpay order id on payment.gatewayOrderId
   - Returns { provider: "razorpay", keyId, razorpayOrderId, amount,
               currency, callbackUrl, prefill, notes } to the frontend

3. OPEN CHECKOUT (Frontend)
   - Loads https://checkout.razorpay.com/v1/checkout.js once
   - Opens the checkout overlay with redirect: true and callback_url
   - Closing the overlay cancels client-side; the record stays "pending"

4. CALLBACK (POST /api/payment/razorpay/callback)
   - Razorpay posts razorpay_order_id, razorpay_payment_id, razorpay_signature
     (or error[...] fields when checkout itself failed)
   - Finds the donation by payment.gatewayOrderId
   - Verifies HMAC-SHA256("<order_id>|<payment_id>", key_secret)
   - Re-fetches the payment from Razorpay and reconciles order, amount,
     currency and status before accepting success
   - Redirects back to /donate-now with the verified result
```

Utility file: `lib/razorpay.js` - `createOrder`, `fetchPayment`,
`verifyPaymentSignature`. Uses `fetch` + built-in `crypto`; no SDK dependency.

Shared helpers live in `lib/paymentGateway.js` (`getActiveGateway`,
`generateOrderId`, `paymentRedirect`) and `lib/donationReceipt.js`.

### 4.4 CCAvenue Encryption / Decryption

CCAvenue uses **AES-128-CBC** encryption:
- **Key**: MD5 hash of `CCAVENUE_WORKING_KEY` (produces 16 bytes)
- **IV**: CCAvenue's fixed 16-byte sequence `0x00` through `0x0f`
- **Encrypt**: `crypto.createCipheriv('aes-128-cbc', md5Key, iv)` → hex output
- **Decrypt**: `crypto.createDecipheriv('aes-128-cbc', md5Key, iv)` → plaintext

Utility file: `lib/ccavenue.js` — exports `encrypt(data, workingKey)` and `decrypt(data, workingKey)`.

### 4.5 Auto-fill Donor Lookup

`GET /api/payment/donor-lookup?q=<email_or_mobile>`
- Finds the latest donation matching the email or mobile and returns the donor's details **masked**, plus a `verificationToken`. Shown: first letters of the name (`A**** K****`), first two of the email (`as****@****`), last two digits of the mobile. PAN, address, city, state and pincode only say `******` when on file, and `hasPan` says whether there is a PAN
- Nothing about past donations (amount, purpose, schemes, status) and no record IDs: `verificationToken` is an encrypted reference to the matched donation (`lib/donations/donorLookupRef.js`, AES-256-GCM), good for 10 minutes for the email code and 2 hours for payment. Payment initiate reads the linked donation from it (`lookup.lookupToken`), never from an ID the browser sends
- 15 lookups per address in 10 minutes (in memory, per server process; the address comes from `lib/clientIp.js`, so a made-up `X-Forwarded-For` doesn't reset it)
- Used by the "Email / Mobile No." field at top of form; the donor can donate with the masked details on file

`POST /api/payment/donor-lookup` returns the full details, in two steps:
1. `{ token, email, mobile }`: both must match the donor's record, then a 6-digit code is emailed. Answer: `{ verified: false, codeSent: true, challengeId, sentTo, message, resendAfterSeconds, verificationToken }`, no details.
2. The same plus `{ challengeId, code }`: `{ verified: true, donor, lastDonation, verificationProof }`. The last donation is only sent here, after the code; the page then fills an empty selection with it or offers "Repeat last donation". Payment initiate needs the proof (encrypted like the reference, good for 30 minutes) to accept edited details; an expired one is refused with `code: "VERIFICATION_EXPIRED"` and the page asks the donor to verify again, keeping their edits. Step 1 accepts the reference for 2 hours so that re-check works; step 2 needs the one refreshed when the code was sent.

Codes are shared with donation history (`lib/donations/emailCodes.js`): 10-minute expiry, 5 attempts, 60 seconds between sends, 5 an hour per email. A code only works for the page it was sent for (`purpose`).

### 4.5.1 Donation History (UAT DON-05)

Public page `/my-donations` (`app/(site)/my-donations/page.js`, `noindex`) rendered by
`components/donations/DonationHistoryClient.js`. The Donate form links to it under
Donor Type; the link text, path and on/off switch are in the DonateNow edit drawer
under "Returning Donor Lookup" (`donateNowHistoryLink`).

1. Donor enters an email or mobile. If it matches a successful donation, `request-otp`
   emails a 6-digit code to the email on the most recent one and tells the donor where it
   went (masked, e.g. `ch*****@gmail.com`). Otherwise no code is sent and the page says
   no donations were found, or that none were completed. Asking again within 60 seconds
   reuses the code already sent; more than 5 codes per email per hour is refused.
2. `verify-otp` checks the code (HMAC-hashed in `donor_history_otps`, 10-minute expiry,
   5 attempts) and sets a 30-minute signed session cookie scoped to
   `/api/public/donor-history`.
3. The list shows successful, non-deleted `donate_now_submissions` for that email only,
   with date, schemes, category, amount and order ID. "Email receipt again" re-sends the
   standard receipt to the donor without the admin copy.

The session key is derived from `NEXTAUTH_SECRET` with its own context string and the
token carries `purpose: "donor-history"`, so a donor-lookup `verificationProof` can't be
replayed as a history session. Mobile OTP isn't implemented (no SMS provider). Tests:
`npm run test:donor-history`.

### 4.6 Site Component: DonateNow

`components/site/DonateNow/`. Edited in the Page Builder: titles and colours, donation type buttons, schemes (with the **Zakat Scheme** switch), form fields, returning donor lookup, QR code and contact details. Prices are built in (`lib/donations/trustedSchemePrices.js`) and read-only in the editor. How the types, the cart and the checks work is in AGENTS.md section 11, under `components/site/DonateNow/DonateNow.js`.

### 4.7 Admin: /admin/donations

- Filter by status and month, search by donor, order ID or receipt number (`?month=YYYY-MM`, `?search=`)
- Details with each line's type, payment details and receipt status
- Download the receipt, send it again, and **Check with CCAvenue** for a donation that isn't successful
- CSV and Excel exports. Donations can't be deleted

---

## 5. Key Conventions

- **Layout:** Pages use a **flat** array of blocks; no nested layout tree. Section blocks can store a `props.layout` array for inner blocks; structure is defined in the Component’s schema and validated on save.
- **componentId in layout:** Can be a MongoDB ObjectId (reference to `Component`) or a string site component ID (e.g. `"Header"`, `"HomeHero"`). Resolved at read time for `baseComponent` and props.
- **Site components:** Implemented under `components/site/`; IDs in `lib/siteComponentRegistry.js` (`SITE_COMPONENT_IDS`). Metadata (global, order, position, enabled) in `SiteComponentMeta`. Creating/deleting via admin API also updates registry and component file.
- **New site components:** follow the same pattern as LatestNews, HomeHero or Subscribe: a folder with three files, an EditForm that loads and saves, an `EDITABLE_SITE_EDIT_FORMS` entry, and the snapshot, preview and refetch in the admin edit page. Full checklist: [NEW_SITE_COMPONENT_CHECKLIST.md](./NEW_SITE_COMPONENT_CHECKLIST.md).
- **Props schema:** Component and site-component edit forms use a shared schema format (see [API.md](./API.md) “Component Props Schema Format”). Site-specific drawer schemas (e.g. Header) live next to the component (e.g. `headerDrawerSchemas.js`).

---

## 6. Maintaining this document

Keep this doc in sync when you change low-level behaviour:

| Change | Update in this doc |
|--------|--------------------|
| **New or changed Mongoose model** | §1 (if DB/connection changes), §2 — add or edit the model table (fields, types, indexes). |
| **New or changed API route** | [API.md](./API.md): method, path, what it does. |
| **New collection or index** | §1 (collections list), §2 (model section and indexes). |
| **Layout block shape or validation** | §2.1 (Layout block table), §5 (Key conventions). |
| **Theme config fields** | §2.10 — add new ThemeConfig fields or document new slices. |
| **Site component registry / metadata** | §2.3, §5 (Site components bullet). |
| **New site component** | Follow [NEW_SITE_COMPONENT_CHECKLIST.md](./NEW_SITE_COMPONENT_CHECKLIST.md). |

After editing, bump the *Last updated* line at the end of the file.

---

## 7. Related Docs

- [API.md](./API.md) — Path convention, auth, public vs admin, props schema format, layout contract, schema change handling, versioning.
- [SITE_COMPONENTS_STORAGE.md](./SITE_COMPONENTS_STORAGE.md) — Site components storage and registry.
- [NEW_SITE_COMPONENT_CHECKLIST.md](./NEW_SITE_COMPONENT_CHECKLIST.md) — Steps for a new site component.
- [COMPONENT_PLATFORM.md](./COMPONENT_PLATFORM.md) — Page builder and component platform.
- [PERMISSIONS.md](./PERMISSIONS.md) — Roles and permissions.

---

*Last updated: 2026-12-31. Donations, the list of models, and the route list moved to API.md.*
