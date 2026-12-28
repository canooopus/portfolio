---
title: "Installing LineageOS on Fire Tablet from Windows"
date: "2026-12-07"
tags: ["Life", "Things"]
---

I recently got my hands on an Amazon Fire HD 10 (11th Gen, 2021 model).

![Amazon Fire HD 10 11th](https://monosukiblog.com/wp-content/uploads/2021/05/fire-hd10-2021-3.jpg)

I unlocked the bootloader and installed LineageOS 24.0 (based on Android 17) along with MindTheGApps instead of keeping it on Fire OS.

The tablet side went fine, but I spent most of my time fighting Windows: driver signing, PowerShell execution policies, and getting `fastboot` and `adb` to recognize the device. Here are the steps that worked for me and how I got past those Windows snags.

> [!WARNING]
> **Before you start**
>
> - This guide is only for the 11th Gen Fire HD 10 and Fire HD 10 Plus (2021 model, codename `trona`). It won't work on other generations or models.
> - Fire OS 7.3.3.1 (`PS7331/4494`) patches the GhostLock kernel vulnerability used for temporary root[^ota]. Skip Wi-Fi during initial setup so it doesn't pull an automatic OTA update.
> - The tablet doesn't charge in Fastboot or Recovery mode, so charge it to **at least 80%** first.

> [!CAUTION]
> **How to avoid hard-bricking**
>
> - Do NOT manually run `fastboot flash` on low-level partitions such as `LK`, `Preloader`, `TZ` (TrustZone), or `TEE`.
> - Running **`fastboot oem relock`** while a custom ROM or custom recovery is installed **will permanently hard-brick the device**. If you ever want to go back to stock firmware (`.bin`), rename the file to `.zip` and flash it through TWRP.
> - Bootloader unlocking and custom ROMs carry their own risk. LineageOS 24.0 is an unofficial beta build, and `trona` devices can have hardware revision quirks like touch screen issues[^revision].

## Overview

On Windows, [4. Windows Fastboot Driver](#4-windows-fastboot-driver) is where things usually get stuck.

```mermaid
flowchart TD
    A[1. Preparation & File Setup] --> B[2. Gain Temp Root via GhostLock]
    B --> C[3. Unlock & Install TWRP via amonet]
    C --> D[4. Build Windows Fastboot Driver]
    D --> E[5. Flash LineageOS Recovery]
    E --> F[6. Wipe Data & adb sideload]
    F --> G[Reboot & Initial Setup Complete]
```

## 1. Prerequisites

I ran everything on Windows 10/11 (64-bit). Make sure your USB Type-C cable supports data transfer. If the connection drops, try a black USB 2.0 port or a USB-A to Type-C cable.

### Downloads

- [ ] **Temporary Root Package (GhostLock)**  
       Download `ghostlock-trona-v1.0.1.zip` from the `[Temp ROOT] Fire HD 10 / Fire HD 10 Plus - 11th Gen (trona/trona_plus)` thread on XDA
      [card](https://xdaforums.com/t/temp-root-fire-fire-hd-10-fire-hd-10-plus-11th-gen-trona-trona_plus.4805804/)
- [ ] **Bootloader Unlock Package (amonet)**  
       Download `amonet-trona-v1.2.0.zip` from the `[UNLOCK][ROOT][TWRP][UNBRICK] Amazon Fire HD 10 / HD 10 Plus 11th Gen 2021 (trona)` thread on XDA
      [card](https://xdaforums.com/t/unlock-root-twrp-unbrick-amazon-fire-hd-10-hd-10-plus-11th-gen-2021-trona.4805805/)
      (Updating to v1.2.0 is required for LineageOS 24.0)
- [ ] **Kindle Fire Drivers**  
       Drivers listed as a prerequisite in the unlock guide
      [card](https://developer.amazon.com/docs/fire-tablets/connecting-adb-to-device.html#install_usb_driver)
- [ ] **Android SDK Platform-Tools (Windows)**  
       Google's lightweight official toolkit containing `adb.exe` and `fastboot.exe` (you don't need the full Android Studio)
      [card](https://developer.android.com/tools/releases/platform-tools)
- [ ] **Fastboot Driver Build Script (`winusb-fastboot`)**  
       Set of 5 files including `make-signing-cert.ps1`, `build-and-install.ps1`, and `.inf` files (used when `fastboot devices` shows no response)
      [card](https://github.com/wjdob/firehd11g-unlock-public/tree/main/stage3-recovery/host/winusb-fastboot)
- [ ] **Windows SDK Installer**  
       Used for catalog signing (`makecat.exe`) of the driver inside `winusb-fastboot`
      [card](https://learn.microsoft.com/windows/apps/windows-sdk/downloads)
- [ ] **LineageOS 24.0 Files**  
       Download the following from the XDA thread (ID: `4808519`) and GitHub release (`lineage-24-trona-v0.1`)
      [card](https://github.com/amazon-oss/releases/releases/tag/lineage-24-trona-v0.1)
      [card](https://github.com/MindTheGapps/17.0.0-arm64/releases/tag/MindTheGapps-17.0.0-arm64-20261127_104311)
  - Recovery image: `recovery.img`
  - ROM package: `lineage-24.0-20261112-UNOFFICIAL-trona.zip`
  - Google Apps: `MindTheGApps-17.0.0-arm64-20260915_222140.zip`

> [!IMPORTANT]
> **Do NOT Unzip the ROM or GApps `.zip` Files**  
> Custom ROMs and GApps are streamed directly to recovery as `.zip` archives (`adb sideload`). Be careful not to extract them by mistake.

### Folder Structure

To keep commands short, organize your working files into the following two folders:

`C:\Users\<username>\Downloads\platform-tools`
: Folder containing ADB / Fastboot and the files to flash to the device (`adb.exe`, `fastboot.exe`, `AdbWinApi.dll`, `AdbWinUsbApi.dll`, `recovery.img`, and the two `.zip` files for the ROM and GApps)

`C:\Users\<username>\Downloads\winusb-fastboot`
: Dedicated folder for the Fastboot driver installation scripts (`make-signing-cert.ps1`, `build-and-install.ps1`, included `.inf` files, etc.)

## 2. Unlocking the Bootloader

First, remove the Fire OS restrictions so you can run a custom bootloader and custom recovery (TWRP).

### Enable ADB Debugging

1. Open **Settings > Device Options > About Fire Tablet** in Fire OS.
2. Tap **Serial Number** 7 times to enable **Developer Options**.
3. Turn on **USB Debugging** inside **Developer Options**.
4. Connect the tablet to your PC via USB. When the _Allow USB debugging?_ prompt appears on the tablet screen, check **Always allow from this computer** and tap **OK**.

### Temporary Root (GhostLock)

Extract `ghostlock-trona-v1.0.1.zip` to any folder and run `root.bat` (`root.sh` on Linux/macOS)[^av].  
The tablet will reboot once, and the console will display `Attempt 1/15` as the process begins.

> [!CAUTION]
> **Do NOT Touch the Tablet While the Exploit Is Running**  
> The swipe lock screen will appear during the process. Do NOT swipe it, press any buttons, or unplug the USB cable.  
> GhostLock relies on kernel heap grooming, so touching the device mid-process will likely crash it. It usually finishes in about 15 seconds, though it can take a few minutes or multiple retries (`Attempt 2/15`, etc.).

Wait until the PC console prompt changes to `trona:/ #`, which confirms you have obtained a temporary root shell (`uid=0`).

Example console output:

```text
Attempt 1/15
Rooting now -- do not touch the device.
```

When it succeeds, the prompt switches to:

```text
trona:/ #
```

### Unlock (amonet)

> [!WARNING]
> Temporary root disappears if the device reboots. **Without touching or rebooting the tablet, and leaving it on the lock screen**, proceed immediately to the next step.

1. Extract `amonet-trona-v1.2.0.zip` to any folder.
2. Run `unlock.bat` (`./unlock.sh` on Linux/macOS) inside the folder.
3. When the disclaimer prompt appears, type <kbd>y</kbd> and press <kbd>Enter</kbd>.
4. Once `Device is in TWRP, it is already unlocked.` is displayed, TWRP is installed on the tablet and the unlock is complete.

Console output during execution looks like this:

```text
Amazon Fire HD 10 / Fire HD 10 Plus (11th Gen) unlock @ by R0rt1z2 & bengris32
This procedure carries a real chance of bricking the device. You accept that risk, the developer takes no responsibility. Do you want to continue? [y/N] y
Waiting for device...
```

When finished, you will see:

```text
Device is in TWRP, it is already unlocked.
Press any key to continue . . .
```

## 3. Choosing a ROM

Once TWRP is installed, you have three OS options:

Fire OS + Magisk (Root)
: Keeps the stock environment while allowing customization

LineageOS 18.1 (Android 11-based)
: A custom ROM focused on stability

LineageOS 24.0 (Android 17-based / UNOFFICIAL)
: The latest custom ROM (this is what I chose)

I went with LineageOS 24.0 and flashed MindTheGApps right before the first boot so Google Play Store and Play Services work from the start.

> [!NOTE]
> **Why Flash GApps Immediately & Why Not Use TWRP**
>
> - **Timing for GApps:** Flashing GApps after the first boot can cause mismatches in the setup wizard or Google Play Services, often forcing you to wipe data again. That's why it's flashed right alongside the ROM.
> - **Why Use LineageOS Recovery:** According to the instructions in XDA thread `4808519`, rather than flashing the ROM ZIP directly in TWRP, the required workflow is: (1) flash the dedicated `recovery.img` via Fastboot -> (2) format data in LineageOS Recovery (required for encryption support) -> (3) send the ROM and GApps via `adb sideload`.

## 4. Windows Fastboot Driver

From the TWRP menu, I selected **Reboot > Bootloader** (or ran `adb reboot bootloader`) to enter Fastboot mode, then ran `fastboot` from `platform-tools` and got stuck here:

```text
C:\Users\<username>\Downloads\platform-tools>fastboot devices
C:\Users\<username>\Downloads\platform-tools>fastboot flash recovery recovery.img
< waiting for any device >
```

Even though `adb` worked, `fastboot devices` returned nothing and stayed stuck on `< waiting for any device >`. This happens because Windows does not automatically assign a default driver to the USB device descriptors presented by the custom bootloader.

I used `winusb-fastboot` to install a signed WinUSB driver and hit four Windows issues in a row:

### Common Issues

1. **Running `.\build-and-install.ps1` opens Notepad**  
   Because I ran it in Command Prompt (`cmd.exe`), Windows launched Notepad, the default app for `.ps1` files. It must be run in PowerShell.
2. **Running `Set-ExecutionPolicy` in `cmd.exe` throws an error**  
   `Set-ExecutionPolicy` is a PowerShell-only cmdlet. I had to search for Windows PowerShell in the Start menu, right-click it, and select **Run as administrator** (so the prompt starts with `PS C:\...>`).
3. **Script execution blocked by `PSSecurityException`**  
   This was caused by the downloaded-file block attribute (`Zone.Identifier`) and PowerShell's execution policy restriction. You can bypass this using `Unblock-File` and relaxing the execution policy for the current process.
4. **`makecat.exe` not found error**  
   After creating a self-signed certificate (`CN=Local Fastboot WinUSB Signing`) with `.\make-signing-cert.ps1`, `.\build-and-install.ps1` stopped because `makecat.exe` (which signs the driver's `.cat` file) wasn't installed on my PC.

#### Error Messages

- **Issue #2 (Running a PowerShell cmdlet in `cmd.exe`):**
  ```text
  'Set-ExecutionPolicy' is not recognized as an internal or external command,
  operable program or batch file.
  ```
- **Issue #3 (Unsigned script blocked):**
  ```text
  .\build-and-install.ps1 : File ... is not digitally signed.
  You cannot run this script on the current system.
  + CategoryInfo          : SecurityError: (:) [], PSSecurityException
  ```
- **Issue #4 (`makecat.exe` missing):**
  ```text
  makecat.exe not found under 'Windows Kits\10\bin\*\x64'. Install the Windows SDK.
  ```

> [!TIP]
> **You Only Need the Signing Tools from the Windows SDK**  
> Download and run the Microsoft Windows SDK installer. To save disk space, uncheck everything except **Windows SDK Signing Tools for Desktop Apps**.

### Working Commands

After installing the SDK component, I ran the following commands in order inside an **Administrator Windows PowerShell** window:

```powershell
# 1. Move to the dedicated winusb-fastboot folder (keep it separate from platform-tools)
cd "C:\Users\<username>\Downloads\winusb-fastboot"

# 2. Unblock downloaded files and relax execution policy for this window only
Get-ChildItem -File | Unblock-File
Set-ExecutionPolicy -ExecutionPolicy Bypass -Scope Process -Force

# 3. Create the self-signed code-signing certificate
.\make-signing-cert.ps1

# 4. Build and install the driver (click "Yes" on the UAC prompt if shown)
.\build-and-install.ps1
```

## 5. Flashing Recovery

Once Windows recognizes the tablet in Fastboot mode, switch back to the `platform-tools` folder and flash the custom LineageOS recovery while the tablet is in Fastboot mode.

```powershell
# Move to the platform-tools folder
cd "C:\Users\<username>\Downloads\platform-tools"

# 1. Confirm Fastboot sees the tablet (a serial-ID-like string should appear)
.\fastboot.exe devices

# 2. Flash LineageOS recovery to the recovery partition
.\fastboot.exe flash recovery recovery.img

# 3. Reboot into LineageOS Recovery
.\fastboot.exe reboot recovery
```

If the tablet boots into the purple/blue LineageOS Recovery UI, it worked.

## 6. Installing ROM & GApps

From here on, you'll alternate between tapping the LineageOS Recovery UI on the tablet and running `adb sideload` on your PC.

> [!WARNING]
> The tablet does not charge while in Recovery mode. Keep an eye on your battery level as you proceed.

### Format Data

LineageOS 24.0 enforces file-based encryption (FBE), so leftover data partitions from Fire OS will cause a boot loop. Be sure to format data first.

1. In the recovery menu, tap **Factory Reset** (or navigate with the <kbd>Volume</kbd> keys and confirm with the <kbd>Power</kbd> button).
2. Select **Format data/factory reset**, then confirm by tapping **Format data**.
3. When `Data wipe complete.` appears at the bottom of the screen, tap the back arrow (`<-`) in the top-left to return to the main menu.

### Sideload LineageOS 24.0

1. From the tablet's main menu, select **Apply update > Apply from ADB**.  
   When `Now send the package you want to apply to the device with "adb sideload <filename>"...` appears at the bottom, it's ready.
2. On your PC (inside the `platform-tools` folder), send the **unextracted ZIP** directly:

```powershell
.\adb.exe sideload lineage-24.0-20261112-UNOFFICIAL-trona.zip
```

The PC will show `serving: ... (~XX%)` as it transfers. Once it finishes with `Total xfer: 1.00x` (or `2.00x`) and the tablet returns to the main menu, the ROM installation is complete.

#### Troubleshooting

- **If you see `no devices/emulators found`:**  
  Either the tablet isn't on the **Apply update > Apply from ADB** waiting screen, or it's a USB port/cable compatibility issue. Put the tablet into the waiting screen and retry; if it still fails, try a USB 2.0 port or a different cable[^adb-empty].
- **If you see `device unauthorized`:**  
  ADB authorization hasn't been granted yet. Accept the authorization prompt on the tablet, or restart the ADB server on your PC:
  ```powershell
  .\adb.exe kill-server
  .\adb.exe start-server
  .\adb.exe devices
  ```

### Sideload MindTheGApps

Once the ROM is flashed, install MindTheGApps immediately without rebooting.

1. Again, on the tablet's recovery screen, select **Apply update > Apply from ADB** to enter waiting mode.
2. On your PC, send the MindTheGApps ZIP as-is:

```powershell
.\adb.exe sideload MindTheGApps-17.0.0-arm64-20260915_222140.zip
```

> [!NOTE]
> Right after transfer starts, the tablet will warn `Signature verification failed. Install anyway?`. This is normal for GApps packages. Tap **Yes** to continue.

### Reboot & Setup

1. Once both sideloads finish and you're back on the main menu, select **Reboot system now**.
2. The LineageOS boot animation will appear while first-boot initialization (encryption setup and DEX optimization) runs. The first boot takes about **2 to 5 minutes**, so leave it alone and don't turn it off.
3. Once the language selection, Wi-Fi setup, and Google Account login screens appear, you're done.

## Troubleshooting

### Temporary Root

The swipe lock screen appeared during `Attempt 1/15`
: The exploit triggers a reboot/render while running. Don't touch the screen or unplug the USB cable; wait until `trona:/ #` appears.

### Driver & Fastboot

`.\build-and-install.ps1` opens Notepad
: You ran a `.ps1` script from `cmd.exe`. Open Windows PowerShell as Administrator and run it there instead.

`'Set-ExecutionPolicy' is not recognized...`
: `Set-ExecutionPolicy` is a PowerShell cmdlet, not a `cmd.exe` command. Switch to PowerShell (where the prompt starts with `PS C:\...>`) and run it again.

`PSSecurityException` (file is not digitally signed)
: Windows blocks downloaded scripts with `Zone.Identifier` and the default execution policy. Run `Get-ChildItem -File | Unblock-File` and `Set-ExecutionPolicy -ExecutionPolicy Bypass -Scope Process -Force`.

`makecat.exe not found under 'Windows Kits\10\bin\*\x64'`
: The catalog signing tool isn't installed. Install **Windows SDK Signing Tools for Desktop Apps** from the Windows SDK installer.

`fastboot devices` gives no response / `< waiting for any device >`
: Windows doesn't have a default driver for this Fastboot device. Run `winusb-fastboot` from its dedicated folder to install a signed WinUSB driver.

### ADB Sideload

`adb: sideload connection failed: no devices/emulators found`
: Recovery isn't on the **Apply from ADB** screen, or the USB connection is flaky. Open **Apply update > Apply from ADB** and retry; if that fails, try a USB 2.0 port or another cable.

`adb: sideload connection failed: device unauthorized`
: ADB authorization hasn't been approved or the auth cache is stale. Accept the prompt on the tablet and run `adb kill-server` -> `adb start-server` on the PC.

## Final Thoughts

Getting Windows set up took way longer than flashing the ROM itself. Once the drivers and signing tools were in place, flashing LineageOS Recovery and sideloading the ZIPs went without a hitch.

This was my first time using a custom ROM, and it feels just like standard Android. Aside from the default Camera and Files apps, the preinstalled apps are pretty bare-bones, so I'd recommend grabbing Google's apps from the Play Store.

<figure>
  <img src="/images/blog/installing_lineageos_on_fire_tablet/home.png" alt="Home screen" />
  <figcaption>Home screen</figcaption>
</figure>

<figure>
  <img src="/images/blog/installing_lineageos_on_fire_tablet/lock.png" alt="Lock screen" />
  <figcaption>Lock screen</figcaption>
</figure>

[^ota]: Some threads report success on 7.3.3.1 `PS7331.4463N`, but if you end up on a patched build, software-based unlocking will be blocked.

[^revision]: Issues such as touch screen glitches have been reported depending on the device hardware revision.

[^av]: Antivirus software or browsers may flag the file as a false positive; the XDA thread notes this is due to the nature of the exploit tool.

[^adb-empty]: If running `adb devices` shows nothing below `List of devices attached`, the tablet is likely in Fastboot mode or another state rather than ADB mode (such as the **Apply from ADB** screen).
