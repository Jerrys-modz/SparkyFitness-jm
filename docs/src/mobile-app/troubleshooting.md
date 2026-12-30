# Troubleshooting

## Getting a Diagnostic Report

If you encounter issues with SparkyFitness, you can generate a diagnostic report to help identify the problem. This report includes logs, configuration details, and system information. No personal data is included, that includes all health, food and exercise related data.

You can find the Diagnostic Report tool on the settings screen by scrolling all the way to the bottom. You will be able to save the report or you can share it directly with the developers on Discord or in a GitHub issue.

![Diagnostic Report](/diagnostic.png)

## Sync Blocked by a Web Application Firewall

A web application firewall (such as CrowdSec AppSec) can refuse a health sync with `403 Forbidden`, with `too_many_args` in its log. A GPS workout holds far more values than the firewall counts.

Update both the server and the app: the app then sends each workout's route and heart rate as a single value. With an older server it sends them as before. A very large sync of other data can still pass a low limit; raise the firewall's argument limit for `/api/health-data` if it does.
