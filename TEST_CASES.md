# MediHelp end-to-end test guide

## Test setup

1. Start MongoDB, the MediHelp server, and the Vite client in separate terminals.
2. Use a disposable database and Razorpay test credentials. Real payments,
   refunds, and helper penalty collection must not be tested with live keys.
3. Create three accounts in separate browser profiles: Patient, Helper, and
   Admin. Set one test account's role to `admin` in the test database.
4. Submit the helper's KYC, then approve it from Admin → Helper verification.
5. Keep Patient, Helper, and Admin dashboards open simultaneously to exercise
   the Socket.IO updates.

> The event countdown starts only after the helper enters the patient's code
> and the server accepts it. The timer begins at that code verification.
> Cancellation penalties are persisted in the event and helper penalty
> balance. A helper penalty balance is a record for admin follow-up, not an
> automatic debit from a bank/UPI account. Razorpay Route or another payout
> provider is not configured by these changes.
>
> Supporting documents and recordings are stored in MongoDB GridFS. Requests
> accept up to five PDF/DOCX/image files (8 MB each) and one voice note
> (maximum two minutes / 6 MB). Helpers may hear the note before accepting;
> supporting documents are only downloadable by the assigned helper after the
> start code is verified. Both are deleted when the request is completed or
> cancelled.

## Branding and form layout

| ID | Steps | Expected |
|---|---|---|
| UI-01 | Open the home page, sign-in/sign-up page, role selection page, and dashboard. | Each page uses the same teal medical-heart mark in a pale green rounded square beside the MediHelp name. |
| UI-02 | Open sign-in and inspect Email, Password, and Sign in. Switch to Create account and inspect all fields and Create account. | Each field, hint, and submit action has clear vertical spacing with no touching labels/inputs/buttons. |
| UI-03 | In the patient request form, select and deselect each type of help. | Selection has a soft background state but no pale outline around selected help options. |
| UI-04 | Open the review dialog and choose rating stars and multiple review traits. | Modal is readable, responsive, keyboard-focusable, and clearly shows the selected rating/traits. |
| UI-05 | Select several request types and inspect each checkbox and label at desktop and mobile widths. | Checkboxes and labels stay on one line, vertically aligned, with a clear consistent gap. |
| UI-06 | Select a visit date/time and inspect the form preview, request review, patient/helper cards, and Admin event details. | Every displayed date/time uses `dd/mm/yyyy, hh:mm AM/PM` (for example `12/11/2026, 01:24 PM`). |
| UI-07 | Review a request, select Back to edit, and inspect the page. | Review closes, the page scrolls to the request form, and every entered value remains populated. |
| UI-08 | Inspect each help option on desktop and a narrow mobile viewport. | Checkbox and label text remain on the same line with a visible gap; the options use a single column on narrow screens if needed. |

## Helper verification

| ID | Steps | Expected |
|---|---|---|
| KYC-01 | Sign in as a helper, submit an ID document, and open the Admin dashboard. | Helper is pending and cannot see/accept open requests; Admin sees the application. |
| KYC-02 | Admin selects Approve. | Helper is approved and can load the available-job feed. |
| KYC-03 | Admin selects Reject, enters a reason, and confirms. Sign in as that helper. | Application disappears from pending list; helper sees the rejection reason and can submit corrected KYC. |
| KYC-04 | As patient/helper, call `GET /api/admin/events` or `POST /api/admin/reject/:accountId` with that account's token. | API returns 403 and makes no admin change. |

## Patient request details and payment

| ID | Steps | Expected |
|---|---|---|
| BOOK-01 | Enter 1 as duration and try to submit. | Browser validation prevents a booking below 2 hours. |
| BOOK-02 | Select 2 hours, then 3, then 4. | Displayed totals are ₹199, ₹299, and ₹399 respectively. |
| BOOK-03 | Enter hospital/date, select at least one help type, add optional notes, then select Review request. | A review dialog shows the exact entered values, chosen help, duration, and total. Back to edit returns to the prefilled form. |
| BOOK-04 | Select Continue to payment with Razorpay test credentials and complete a test payment. | Verified request appears as OPEN in patient history and in the connected helper feed without refresh. |
| BOOK-05 | Start checkout, choose Back to edit, submit the form to review again, and choose Continue to payment. Also dismiss checkout and retry from the pending request card. | A new checkout opens each time; form data stays prefilled and the pending request is not duplicated. |
| BOOK-06 | Inspect payment with missing credentials or cancel a Razorpay test checkout. | The UI reports a payment/configuration error; the request is not incorrectly marked OPEN. |
| BOOK-09 | Begin checkout for a new request and dismiss/cancel the Razorpay test checkout. Close/return from the review flow without refreshing. | The saved request appears immediately as PENDING PAYMENT, with Continue to payment and Cancel request actions. |
| BOOK-07 | In the review dialog choose Back to edit, change the duration/details, review again, and continue. | Pending draft is updated and a new order is created for the recalculated amount. |
| BOOK-08 | Try `POST /api/events` with a 1-hour duration or invalid help type. | API rejects invalid request data; no open job is created. |

## Supporting documents and patient voice messages

| ID | Steps | Expected |
|---|---|---|
| MEDIA-01 | As a patient, attach one PDF and one image to a new request and continue to payment. | Files upload to the event; names show as uploaded; the request retains them after a checkout dismissal or dashboard reload. |
| MEDIA-02 | Attach more than five files, an unsupported file type, or a file larger than 8 MB. | The client or API rejects the selection/upload with a clear error; invalid media is not saved. |
| MEDIA-03 | Start recording a voice message, speak, stop, and play the local preview. | Browser asks for microphone permission, recording can be stopped/reviewed, and the 2-minute limit is enforced. |
| MEDIA-04 | Continue to payment after recording. Open the request from an approved helper account while it is OPEN. | Helper can play the patient’s voice message before accepting; audio bytes are served only through the authenticated endpoint. |
| MEDIA-05 | As an approved helper, try downloading a request’s supporting document before accepting and again after accepting but before entering the code. | Both attempts are denied; no document content is returned. |
| MEDIA-06 | Enter the correct patient code as the assigned helper. | Documents become available to download on the active job; wrong code does not grant access. |
| MEDIA-07 | Try to read the voice note or supporting files from another patient, an unapproved helper, and an unrelated account. | API returns 403/404 and does not return media bytes. |
| MEDIA-08 | Complete an event, then cancel a separate event (including an unpaid draft). Try to load its media endpoints and inspect its GridFS records. | Media endpoints return 404, event media references are cleared, and corresponding GridFS file/chunk records are deleted. |

## Live job feed and assignment

| ID | Steps | Expected |
|---|---|---|
| LIVE-01 | Keep approved helper dashboard open. Patient completes payment for a new request. | New request appears in Available jobs without helper refresh. |
| LIVE-02 | Helper selects Accept job. | The request disappears from Available jobs, appears in active jobs immediately, and patient sees helper assignment/phone without refresh or alert dialog. |
| LIVE-03 | Two approved helper sessions accept the same open request at nearly the same time. | One succeeds; the other gets a conflict and cannot become assigned. |
| LIVE-04 | Inspect helper job cards and responses from `/api/events/open`, `/api/events/helper/active`, and accept API. | The patient’s 4-digit meeting code is never shown or returned to the helper. |
| LIVE-05 | Accept a request, then inspect active job on both dashboards. | Both show the accepted state but no countdown until the helper enters the patient's code. |
| LIVE-06 | Helper selects Call patient. | Device phone handler opens with the patient's registered number. |
| LIVE-07 | Complete or cancel an assignment, then inspect helper Event history. | Assignment appears in history with correct status; cancellation history includes actor and reason. |
| LIVE-08 | Keep Admin → Event details open. Create a request and then complete a test payment. | Admin sees the pending event as soon as it is saved and its OPEN status updates live after payment; no refresh is needed. |
| LIVE-09 | Helper accepts an open event while both dashboards are connected. | Patient and helper receive an in-app alert; status updates immediately; no timer is shown or counted down yet. |
| LIVE-10 | Keep Admin → Event details open and have a helper accept one of the displayed open requests. | The matching event immediately changes to ACCEPTED in Admin without refreshing. |

## Start code, timer, and completion

| ID | Steps | Expected |
|---|---|---|
| CODE-01 | Patient opens an accepted request and reads the 4-digit code to the helper in person. | Code is visible to the patient and not included in helper job data. |
| CODE-02 | Helper enters an incorrect code and selects Start event. | API rejects the code; status stays ACCEPTED and no start time is recorded. |
| CODE-03 | Helper enters the correct code and starts the event. | Status becomes ONGOING and both dashboards update live; server records `startedAt` and sets `endsAt` to `startedAt + duration`. Countdown begins at code verification. |
| CODE-07 | Accept an event and wait for at least one minute before entering the correct code. | No timer runs while status is ACCEPTED; after code entry the full booked duration starts. |
| CODE-04 | Before code entry, inspect the helper UI and attempt to complete the job/API call. | Completion button is unavailable; direct completion API returns 400. |
| CODE-05 | After correct code entry, select Mark as completed. | Status becomes COMPLETED, meeting code is cleared, patient gets a live update, helper history updates, and patient can review. |
| CODE-06 | After completion, inspect patient request and admin event details. | Code is expired/cleared; completion timestamp is present. |

## Cancellation choices and penalties

| ID | Steps | Expected |
|---|---|---|
| CANCEL-01 | Patient cancels a request while status is OPEN. Select at least one reason and submit. | Request changes to CANCELLED, reason/custom text is recorded, penalty is 0%, code expires, and full refund is initiated if paid. |
| CANCEL-15 | Patient cancels an event from the PENDING PAYMENT card without completing checkout. | The request is cancelled with ₹0 penalty and no refund/payment action; no admin adjustment is charged. |
| CANCEL-02 | Patient cancels after helper acceptance but before entering the start code. | Modal offers multiple reasons and custom details; default 10% penalty is recorded and refund is reduced by the penalty amount. |
| CANCEL-03 | Helper cancels an ACCEPTED request before code entry. | Helper-specific reason choices appear; default 10% penalty is recorded against helper and patient refund is initiated. |
| CANCEL-04 | Patient or helper cancels after code entry (ONGOING). | Default penalty is 20%; reason, custom details, charged party, amount, and refund status are recorded. Code is cleared. |
| CANCEL-05 | Cancel an event without selecting a reason. | Client/API refuses the cancellation and the event status does not change. |
| CANCEL-06 | Admin opens Admin → Event details for a cancelled event. | Admin sees who cancelled, selected reasons, custom message, applied percentage/amount, refund status, and event timeline. |
| CANCEL-07 | Admin changes both penalty percentages to test values (for example 5 and 15) and saves before cancelling another event at each stage. | New values are validated (0–100), saved per event, and used in the corresponding cancellation calculation. |
| CANCEL-09 | Cancel an OPEN request and inspect the patient, helper (if assigned), and admin views. | Penalty is ₹0 and displays Applied to: none (not patient or helper). |
| CANCEL-10 | Cancel accepted/ongoing requests separately as patient and helper. | Penalty is assigned to the cancelling party. Patient cancellations deduct it from the patient refund; helper cancellations record it against the helper balance and refund the patient in full. All views and alerts name the charged party correctly. |
| CANCEL-11 | Admin applies a positive adjustment with a reason, then cancel an accepted request as helper. | The base percentage penalty plus adjustment is capped at the booking amount; reason is visible to both participants and Admin; helper penalty balance records the final amount. |
| CANCEL-12 | Admin applies a negative adjustment with a reason, then cancel an accepted/ongoing request as patient. | The adjustment reduces the percentage penalty, never below ₹0; the patient sees the adjustment reason and only the remaining penalty is deducted from the refund. |
| CANCEL-13 | Try to save a non-zero admin adjustment without a reason, outside the booking amount, or after cancellation/completion. | API rejects the invalid change and leaves event penalty terms unchanged. |
| CANCEL-14 | Cancel accepted/ongoing requests as both roles while both dashboards remain connected. | Patient and helper receive live cancellation alerts that identify cancellation actor, final penalty amount, and the account it was applied to. |
| CANCEL-16 | Have a helper cancel an accepted request with the default ₹19.90 penalty. | Participant alert is red and reads “Request cancelled by helper. ₹19.90 penalty applied to the helper.” |
| CANCEL-08 | Cancel with Razorpay configured to fail refund, then inspect event details. | Cancellation is visible, `refundStatus` is FAILED, and admin sees that manual refund review is needed. |

## Review flow and persistence

| ID | Steps | Expected |
|---|---|---|
| REVIEW-01 | Complete an event with the helper start code and open the patient dashboard. Select Leave review. | Review modal offers 1–5 accessible stars, multiple selectable experience traits, and an optional comment. |
| REVIEW-02 | Submit a rating and traits/comment. | Review saves, helper's aggregate rating/count update, and the Leave review action disappears immediately. |
| REVIEW-03 | Reload the patient dashboard. | Previously reviewed event still has no Leave review action; client loads review IDs from the API. |
| REVIEW-04 | Submit another review for the same event using the API/devtools. | API rejects the duplicate; only one review exists for that event. |
| REVIEW-05 | Attempt review before event completion or by a different patient account. | API rejects the review with 400/403 and rating is unchanged. |

## Realtime and API security

| ID | Steps | Expected |
|---|---|---|
| RT-01 | Keep patient and helper dashboard sockets connected while accepting, starting, completing, and cancelling an event. | State changes are reflected live; no full-page reload is needed. |
| RT-02 | Disconnect/reconnect the browser network, then wait for the socket to reconnect. | Socket reauthenticates with the MediHelp session and subsequent updates arrive. |
| RT-03 | Call protected event/review/admin endpoints without a token or with an invalid token. | API returns 401; no record is changed. |
| RT-04 | Start client/server with Clerk variables unset and without ngrok. | Signup, login, and local API work without Clerk or its webhook tunnel. |

## Notes about test coverage

The repository does not currently have a configured automated test runner, so
the cases above are manual browser/API acceptance tests. Payment completion and
refunds require Razorpay **test-mode** credentials. These changes do not create
Razorpay Route payouts or automatically debit a helper's bank/UPI account;
helper penalties are recorded in the MediHelp penalty balance for follow-up.

Use Razorpay's published test-mode payment details only while the Razorpay
test keys are configured. PayU test-card data is not guaranteed to work in this
Razorpay checkout. Do not enter real card details or use live credentials for
these test cases.
