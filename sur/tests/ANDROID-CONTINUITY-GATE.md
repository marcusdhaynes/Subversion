# Android release gate (unpublished candidate)

Public v0.1.20 is package com.marcusdhaynes.subversion, versionCode 1020, targetSdk 37, ARM64 only, signer SHA256 5471dc252d3480b2d1369825220f1a050c8ab435f543804ecc2763b36346db34, APK SHA256 67cde5fef7af799cd737451c8da35dbeb6f7c0302445ff87826873fa8fca1a43. Held SUR candidate from run 51315602217 is code 36 and targetSdk 35, rejected for production, despite matching signer. Audit run 51322731464 confirms this.

Allocate SUR_ANDROID_VERSION_CODE explicitly above **all** published native versions; 1020 is the currently observed floor, not a perpetual version allocator. Preserve native target 37. Check current live releases before allocating to avoid branch/version collisions. Existing signed artifact must never be published as an upgrade.

The native legacy APK only includes arm64-v8a; an x86_64 emulator without certified native bridge cannot establish exact installed-upgrade parity. Require ARM64 device/emulator with synthetic project/media fixture, measure original install timestamp and storage continuity, validate actual Tauri WebView origin before changing origin, ensure video media input, subtitle timing/rendering, project settings, import/export and blob download parity. Do not claim success based on fixture-only tests or user files. Do not expose data or change any other app.

No publication or key changes. The signed content feed remains blocked until verified available with original pinned public key.
