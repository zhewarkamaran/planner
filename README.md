# Planner

WFM capacity-planning app for the customer-services WFM unit (Arabic / English).

- Live app: https://zhewarkamaran.github.io/planner/
- Android APK: https://zhewarkamaran.github.io/planner/download/Planner.apk
- Training mode (demo data on the device only, no database): https://zhewarkamaran.github.io/planner/?training=1
- Backend: Firebase Authentication (email/password) + Cloud Firestore (europe-west3). Access is enforced by `firestore.rules`.
- `android/` is a Trusted Web Activity wrapper built by GitHub Actions; the APK is signed outside GitHub with a private key.

No company data is stored in this repository.
