# Diet Tracker - Obsidian Plugin

A proof-of-concept Obsidian plugin for tracking diet and weight.

## Features

- **Dashboard View**: Opens in the main tab area with diet tracking widgets
- **Weight Tracker Widget**:
  - Displays current weight
  - Shows rolling 7-day average
  - Trend indicator (up/down from average)
  - Log new weight entries with protocol or custom time

## Installation (Development)

1. Clone this repo into your vault's `.obsidian/plugins/` folder
2. Install dependencies:
   ```bash
   yarn install
   ```
3. Build the plugin:
   ```bash
   yarn build
   ```
4. Enable the plugin in Obsidian Settings → Community plugins

## Development

Run in watch mode:
```bash
yarn dev
```

## Usage

1. Click the apple icon in the left ribbon, or use command palette: "Diet Tracker: Open Dashboard"
2. The dashboard opens with the Weight Tracker widget
3. To log weight, enter your weight and click "Log Weight"
4. Data is stored in `weights.csv` in your vault root

## CSV Format

The `weights.csv` file uses this structure:
```
date,weight_kg,time,notes,
2026-05-17,75.5,protocol,,
2026-05-16,75.8,08:30,weighed after breakfast,
```

- `date`: ISO date format (YYYY-MM-DD)
- `weight_kg`: Weight in kilograms
- `time`: Either "protocol" (first thing in morning) or custom time (HH:MM)
- `notes`: Optional notes
