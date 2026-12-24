# youtube-webos

An upgraded fork of webosbrew's youtube-webos with extended features and fixes.

## Added Features
- Full support for webOS 3, 4, 5, 6, 22, 23, 24, and 25 (2016 and newer LG TVs) (webOS 1 and 2 currently not supported)
- Enhanced AdBlock Engine: New schema-based filtering system (cleaner Home, Search, and Shorts)
- Filter out QR code + Shop button overlays during video playback
- Enhanced Menu UI + Themes
- Auto Login - bypasses account selection screen
- Force Max Quality
- Hide Endcards
- Shortcuts - Programmable 0-9 key shortcuts during video playback
- Guest Mode: Hides annoying "Sign in" prompts

- SponsorBlock: Highlight feature added
-- All segment types added (Hook, Tangents, muted segments)
-- Color selector for all segments
-- Segment UI list replicating desktop segment list
-- Jump to highlight segment with blue button on LG remote
-- Per-segment options including auto skip, manual skip, show in progress bar, and disabled
-- Skip Segments Once option

- Toggle display on/off with red button on LG remote for OLED TVs + persistent keepalive
- Return YouTube Dislike - added to description tab in video
- [DeArrow](https://dearrow.ajay.app/): crowdsourced titles and thumbnails instead of clickbait (off by default, its own settings tab)
- Playback Speed (experimental, webOS 23 and newer): 0.25x to 2x with the pitch kept, from YouTube's own Speed menu or a button mapping
- Display Time in UI: Smart clock (time, or date and time in your TV's language) that hides during fullscreen and when description panel is open
- YouTube app fixes - Full video description panel hack to restore visual elements and enable full navigation
- Customizable YouTube UI fixes such as multiline titles and video shelf opacity for better visibility
- Bug fixes, UI fixes

## Improvements
- Rewritten codebase optimized for performance and efficiency to support LG TV hardware

Review changes made since 0.3.8 [here](https://github.com/NicholasBly/youtube-webos/blob/main/CHANGELOG.md)

<img width="642" height="752" alt="webOS_TV_26_Simulator_1 5 0_x16zOsWFaw" src="https://github.com/user-attachments/assets/046b0361-0648-4750-ab97-0b64b553ec17" />

<img width="642" height="631" alt="webOS_TV_25_Simulator_1 4 3_UaFvPZ67yL" src="https://github.com/user-attachments/assets/61963e1b-8211-439a-9f66-50b669940233" />

<img width="642" height="576" alt="webOS_TV_25_Simulator_1 4 3_uW1aZQeVle" src="https://github.com/user-attachments/assets/877a22b6-6814-457b-926c-cac50ed36077" />

<img width="1280" height="720" alt="image" src="https://github.com/user-attachments/assets/84c8b6b3-4c82-4a63-9100-b236f2dd3225" />

<!--![Configuration Screen](https://github.com/NicholasBly/youtube-webos/blob/main/screenshots/webOS_TV_24_Simulator_mKe8Gv7zXq.png?raw=true)-->
![Segment Skipped](https://github.com/NicholasBly/youtube-webos/blob/main/screenshots/2_sm_new.png?raw=true)

## Features

- Advertisements blocking
- [SponsorBlock](https://sponsor.ajay.app/) integration
- [Autostart](#autostart)

**Note:** Configuration screen can be opened by pressing 🟩 GREEN button on the remote.

## Pre-requisites

- Official YouTube app needs to be uninstalled before installation.

## Installation

- Use [webOS Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel) - add the repo link for your TV:
  - webOS 22 and newer (2022+ TVs): https://raw.githubusercontent.com/NicholasBly/youtube-webos/main/repo-webos22.json (from version 0.8.6)
  - webOS 3 to 6: https://raw.githubusercontent.com/NicholasBly/youtube-webos/main/repo.json. It lists the webOS 22+ package too, but its Launch button in Homebrew Channel does nothing there: open the app from the TV's home screen
- Use [Device Manager app](https://github.com/webosbrew/dev-manager-desktop) - see [Releases](https://github.com/NicholasBly/youtube-webos/releases) for a
  prebuilt `.ipk` binary file. A webOS22+ .ipk is available for users on 2022+ TVs, supporting webOS22-25. These are lighter, more optimized builds for newer hardware, without translation layers needed for older TVs.
- Use [webOS TV CLI tools](https://webostv.developer.lge.com/develop/tools/cli-installation) -
  `ares-install youtube...ipk` (For more information on configuring the webOS CLI tools, see [below](#development-tv-setup))

The first start opens YouTube's own sign-in page (a QR code and yt.be/activate). That is normal, and not the store app coming back: press 🟩 GREEN, which only opens the settings in this app. No colour buttons on your remote? The LG ThinQ phone app has them.

## Configuration

Configuration screen can be opened by pressing 🟩 GREEN button on the remote.
Black screen / OLED mode can be toggled by pressing 🟥 RED button on the remote.

### Autostart

In order to autostart an application the following command needs to be executed
via SSH or Telnet:

```sh
luna-send-pub -n 1 'luna://com.webos.service.eim/addDevice' '{"appId":"youtube.leanback.v4","pigImage":"","mvpdIcon":""}'
```

This will make "YouTube AdFree" display as an eligible input application (next
to HDMI/Live TV, etc...), and, if it was the last selected input, it will be
automatically launched when turning on the TV.

This will also greatly increase startup performance, since it will be runnning
constantly in the background, at the cost of increased idle memory usage.
(so far, relatively unnoticable in normal usage)

In order to disable autostart run this:

```sh
luna-send-pub -n 1 'luna://com.webos.service.eim/deleteDevice' '{"appId":"youtube.leanback.v4"}'
```

## Building

- Clone the repository

```sh
git clone https://github.com/NicholasBly/youtube-webos.git
```

- Enter the folder and build the App, this will generate a `*.ipk` file.

```sh
cd youtube-webos

# Install dependencies (need to do this only when updating local repository / package.json is changed)
npm install

npm run build && npm run package
```

- Building needs Node.js 22.22.3 or newer (or Node.js 24+). `npm run build:modern` builds the webOS 22+ version.

- Test builds: `npm run build -- --env build=2` (or `npm run build:modern -- --env build=2`) shows "YouTube Extended 0.8.5 b2" in the settings heading. Pushing to the `test` branch with a commit title like "0.8.5 build 2" makes GitHub build and post the test build by itself (docs/ARCHITECTURE.md, "Working on the project").

- Run the test suite (formatting, lint, type checks, both builds and every test script against a simulated webOS browser) before a release:

```sh
npm test

# Faster: only the webOS 22+ build and the tests that need no build
npm run test:quick
```

- How the code is organised: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) is the overview, and [docs/CODEMAP.md](docs/CODEMAP.md) maps every module and function (what it does, what calls it, which settings and YouTube elements it touches). After changing code, run `npm run codemap` to update the map. Updating dependencies safely: [docs/DEPENDENCIES.md](docs/DEPENDENCIES.md).

## Development TV setup

These instructions use the [webOS CLI tools](https://github.com/webos-tools/cli).
See <https://webostv.developer.lge.com/develop/tools/cli-introduction> for more information.

### Configuring webOS CLI tools with Developer Mode App

This is partially based on <https://webostv.developer.lge.com/develop/getting-started/developer-mode-app>.

- Install Developer Mode app from Content Store
- Enable Developer Mode
- Enable key server and download TV's private key: `http://TV_IP:9991/webos_rsa`  
  The key must be saved under `~/.ssh` (or `%USERPROFILE%\.ssh` on Windows)
- Configure the device using `ares-setup-device` (`-a` may need to be replaced with `-m` if device named `webos` is already configured)
  - `PASSPHRASE` is the 6-character passphrase printed on screen in developer mode app
  - `privatekey` path is relative to `${HOME}/.ssh` (Windows: `%USERPROFILE%\.ssh`)

```sh
ares-setup-device -a webos -i "username=prisoner" -i "privatekey=webos_rsa" -i "passphrase=PASSPHRASE" -i "host=TV_IP" -i "port=9922"
```

### Configuring webOS CLI tools with Homebrew Channel / root

- Enable SSH in Homebrew Channel app
- Generate SSH key on developer machine (`ssh-keygen -t rsa`)
- Copy the private key (`id_rsa`) to the `~/.ssh` directory (or `%USERPROFILE%\.ssh` on Windows) on the local computer
- Append the public key (`id_rsa.pub`) to the `/home/root/.ssh/authorized_keys` file on the TV
- Configure the device using `ares-setup-device` (`-a` may need to be replaced with `-m` if device named `webos` is already configured)
  - `privatekey` path is relative to `${HOME}/.ssh` (Windows: `%USERPROFILE%\.ssh`)

```sh
ares-setup-device -a webos -i "username=root" -i "privatekey=id_rsa" -i "passphrase=SSH_KEY_PASSPHRASE" -i "host=TV_IP" -i "port=22"
```

## Installation

```sh
npm run deploy
```

## Launching

- The app will be available in the TV's app list. You can also launch it using the webOS CLI tools.

```sh
npm run launch
```

To jump immediately into some specific video use:

```sh
npm run launch -- -p '{"contentTarget":"v=F8PGWLvn1mQ"}'
```
