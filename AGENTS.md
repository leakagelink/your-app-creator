<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep merchant deposit destinations in singleton app settings, separate from worker payout methods; admin-only RPCs control them to prevent payment redirection.
- Store merchant QR images in a private dedicated bucket and expose only the currently saved image to signed-in customers; worker payout QR access stays separate.
- Anonymous settings reads are column-limited to singleton ID and commission; merchant details require a signed-in session to prevent public bank disclosure.
- APK and merchant QR storage have no client read policies; server functions sign only the current release or, after session verification, the currently saved merchant QR, preventing access to other uploads.
- Keep Comnexa credentials and OTP hashing in server-only code; durable, service-only OTP records enforce expiry, single use and SMS abuse limits across stateless requests.
- Mobile accounts use a deterministic internal email and user-chosen password after OTP verification; preserve existing email login and never link unverified profile phone numbers to existing accounts.
- Automatic deposit approval trusts only bank-credit SMS posted by the single admin-registered reader phone; its key is stored hashed, checked in the database, and each bank reference credits a wallet once, to stop forged or replayed payments.
- Native Android code (SMS receiver, `UpiSms` plugin) lives in `android/app/src/main/java/com/badre/electrician`; the web side reaches it only through `src/lib/upi-reader.ts` so the site still runs in a browser.
- Android has two flavors: `customer` (no SMS permission, the APK customers download) and `admin` (`.admin` id, SMS permission and receiver in `android/app/src/admin`); keep SMS out of `main` because Play Protect blocks sideloaded apps that request it.
