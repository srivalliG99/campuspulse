# CampusPulse — Campus Grievance & Resolution Portal

CampusPulse is a campus grievance and resolution platform organized as a single monorepo with separate directories for the web portal and the Android mobile application.

## Repository Structure

```text
campus-grievance/
├── web-portal/             # React + Vite web application
└── android-app/
    ├── mobile-web/         # React + Vite + Capacitor web bundle
    └── android/            # Native Android Gradle project (Capacitor)
```

## Tech Stack

- **Frontend:** React 18, Vite, Lucide Icons, Recharts
- **Backend / Auth / Storage:** Supabase (`@supabase/supabase-js`)
- **Mobile Wrapper:** Capacitor 9 (`@capacitor/core`, `@capacitor/android`, `@capacitor/app`)

## Portals & Core Features

- **Student Portal, Worker Portal & Principal Portal** (`StudentPortal`, `WorkerPortal`, `PrincipalPortal`)
- **Grievance Tracking:** Status badges, priority selection/badges, timelines, comments, media capture & gallery, and worker feedback
- **Utilities & Personalization:** Notifications, calendar view, profile/settings, theme/wallpaper & appearance customization, multi-language support, categorizer, and grammar polisher

## Getting Started

### 1. Web Portal (`web-portal/`)

```bash
cd web-portal
npm install
```

Create a `.env` file in `web-portal/` with your Supabase environment variables, then run:

```bash
npm run dev
```

To create a production build:

```bash
npm run build
```

### 2. Android App (`android-app/`)

#### Build and Sync Mobile Web Assets

```bash
cd android-app/mobile-web
npm install
```

Create a `.env` file in `android-app/mobile-web/` with your Supabase environment variables, then build and sync with Capacitor:

```bash
npm run build
npx cap sync android
```

#### Open / Build Native Android Project

Open `android-app/android/` in Android Studio, or build from the command line using Gradle:

```bash
cd android-app/android
./gradlew assembleDebug
```
