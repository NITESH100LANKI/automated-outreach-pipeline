# Demo Script — Outreach Pipeline

This guide outlines the walkthrough to demonstrate the full end-to-end capabilities of the Outreach Pipeline in under 5 minutes.

## Prerequisites

1. **Verify environment config:** Ensure `.env` is initialized. If running a local mock demo (recommended), `DRY_RUN` should be `true` and API keys can remain as mock placeholders.
2. **Start services:**
   * Run Redis (or make sure Docker is up: `npm run docker:up`).
   * Run the Next.js frontend and the background workers concurrently:
     ```bash
     npm run dev
     ```

---

## The Demo Walkthrough

### Step 1: Launch the Campaign
1. Open your browser and navigate to the dashboard at: `http://localhost:3000`.
2. Click **+ New Campaign** in the top right.
3. In the input box, type `stripe.com` (or click on the example label).
4. Click **Launch Pipeline**.

### Step 2: Live Pipeline Processing
1. You will be redirected to the campaign progress screen (`http://localhost:3000/dashboard/<id>`).
2. Watch the stages process live:
   * **Stage 1 (Ocean.io):** Locates lookalike companies. With `stripe.com`, it finds Braintree, Adyen, Square, and Paddle.
   * **Stage 2 (Prospeo):** Queries decision-makers. It will extract 3 senior contacts (CEO, Head of Growth, CTO) per company.
   * **Stage 3 (EazyReach):** Resolves verified email addresses.
   * **Stage 4 (Templates):** Enhances cold outreach drafts using the Google Gemini API (or falls back to mock template rendering if no key is configured).
3. The page polls progress automatically and will automatically redirect you to the review dashboard once complete.

### Step 3: Safety Review & Approval
1. You are now at the **Review & Approve** dashboard.
2. Expand the accordion rows for each target company to see the details:
   * Contact name, job title, and verified email.
   * Lookalike similarity scores (e.g. Braintree: 95% similarity).
3. Click the **Preview** button on any contact row to inspect the generated email subject and body. Notice the highly personalized pitch referencing their specific title and lookalike domain context.
4. Select/deselect emails using checkboxes:
   * Click **Select All** to check all drafts.
   * Click **✓ Approve Selected** to authorize them.
   * Notice the status updates to `APPROVED` dynamically.

### Step 4: Dispatch Campaign
1. Click the green **Send Emails** button in the top header.
2. Since `DRY_RUN=true` is set by default, the system will instantly process the send queue in the background.
3. Watch the progress update in real-time. The emails status will change to `SENT` once completed.
4. The pipeline status will advance to a final **Pipeline Complete!** state.
5. Check your terminal worker logs to see the outputs of simulated email dispatches:
   ```text
   [2026-06-06T12:00:00Z] [INFO ] [brevo] [DRY RUN] Would send email {"to":"Sarah Mitchell <sarah.mitchell@braintreepayments.com>","subject":"..."}
   ```
