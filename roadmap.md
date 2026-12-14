# Tasks
- [x] Restrict public payment settings and APK/merchant QR reads for the three selected security findings.
- [x] Verify selected access rules, seven tests, home APK download and signed-out QR rejection; update selected scan statuses.
- [x] Add secure admin bank, UPI and QR settings.
- [x] Show saved payment details in customer deposits.
- [x] Verify admin save/reload, empty customer state, destination rules and RPC permissions.
- [ ] Verify actual bank/UPI/QR display and payment flow — waiting for admin to save real merchant payment details.

## Comnexa mobile authentication
- [x] Add durable OTP verification and SMS abuse limits.
- [x] Add mobile signup, mobile/password login and OTP password recovery while preserving email login.
- [x] Test server protections and browser login forms.
- [ ] Verify actual SMS delivery and completed signup — waiting for the user's test mobile number and received OTP.

## Automatic UPI payment
- [x] Bank SMS reader, one-time reference matching and automatic wallet approval (rules tested).
- [x] Admin controls: connect reader phone, on/off switch, list of bank payments.
- [x] Split Android into customer (no SMS) and admin (SMS reader) apps so Play Protect allows customer installs.
- [ ] Build both apps, install the admin app over USB, connect the admin phone and make one real payment — waiting on the user's phone and Windows build.
