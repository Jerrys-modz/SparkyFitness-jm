# Home Assistant Installation Guide

SparkyFitness can run as a [Home Assistant](https://www.home-assistant.io/) app (called an add-on before 2026.2), on the same machine as Home Assistant OS. One app holds the database, the server and the website, so there is nothing else to set up.

This is the SparkyFitness server itself. To show your numbers as sensors from a server you already run, use the [Home Assistant integration](/features/home-assistant) instead. You can use both together.

## Install

1. In Home Assistant, open **Settings → Apps** and then the app store.
2. Open the three-dot menu, choose **Repositories**, and add `https://github.com/CodeWithCJ/SparkyFitness`.
3. Install **SparkyFitness**. It needs a 64-bit machine (amd64, or aarch64 such as a Raspberry Pi 5) with about 1 GB of memory free. The first install takes several minutes.
4. On the **Configuration** tab, set **Public URL** to the address you will open, such as `http://homeassistant.local:3004`, and set **Timezone**.
5. Start the app and choose **Open Web UI**. The first start prepares the database and can take a couple of minutes.
6. Create your account. To make it an administrator, enter its address in **Admin email** and restart the app. Turn on **Disable signup** once everyone has an account.

## What Home Assistant manages for you

| Setting | Value |
| --- | --- |
| Address | Port `3004`, plus a sidebar page that also works through Home Assistant Cloud |
| Database | PostgreSQL 18, inside the app |
| Passwords and keys | Made on the first start and kept with the app's data |
| Backups | Part of Home Assistant's backups. The app stops while it is backed up |
| Updates | Offered for each SparkyFitness release |
| Garmin Connect | Off until you turn on **Enable Garmin** |

## Connecting the mobile app

The phone app accepts only an `https://` address. Put a reverse proxy with a certificate in front of port `3004`, such as the Nginx Proxy Manager app, set **Public URL** to its `https://` address, restart, and enter the same address on the phone. The sidebar page's address does not work on the phone.

## Good to know

- Password reset emails and connections such as Fitbit or Withings return to the address you started from. Start them from the **Public URL**, not the sidebar.
- Any setting without its own field can go in **Extra environment variables**. See [Environment Variables](/install/environment-variables).
- Removing the app together with its data deletes the database. Make a backup first.

Every option is explained on the app's own **Documentation** tab.
