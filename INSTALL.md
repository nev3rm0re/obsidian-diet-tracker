# Installation

## Prerequisites

- [Obsidian](https://obsidian.md/) installed
- Node.js and Yarn installed (for building)

## Build the Plugin

```bash
cd /path/to/obsidian-diet-tracker
yarn install
yarn build
```

## Install to Obsidian

### 1. Find your vault's plugins folder

Your Obsidian vault has a `.obsidian/plugins/` directory. If it doesn't exist, create it.

```bash
# Replace with your actual vault path
VAULT_PATH="$HOME/Documents/MyVault"

mkdir -p "$VAULT_PATH/.obsidian/plugins/diet-tracker"
```

### 2. Copy the plugin files

```bash
# From the plugin project directory
cp main.js manifest.json styles.css "$VAULT_PATH/.obsidian/plugins/diet-tracker/"
```

### One-liner (adjust vault path)

```bash
VAULT_PATH="$HOME/Documents/MyVault" && \
mkdir -p "$VAULT_PATH/.obsidian/plugins/diet-tracker" && \
cp main.js manifest.json styles.css "$VAULT_PATH/.obsidian/plugins/diet-tracker/"
```

## Enable the Plugin

1. Open Obsidian
2. Go to **Settings** → **Community plugins**
3. Disable **Restricted mode** if prompted
4. Find **Diet Tracker** in the list and enable it

## Verify Installation

- Click the apple icon (🍎) in the left ribbon
- Or use Command Palette: `Diet Tracker: Open Dashboard`

## Development Workflow

For active development, you can symlink instead of copying:

```bash
VAULT_PATH="$HOME/Documents/MyVault"

# Remove existing folder if present
rm -rf "$VAULT_PATH/.obsidian/plugins/diet-tracker"

# Create symlink
ln -s "$(pwd)" "$VAULT_PATH/.obsidian/plugins/diet-tracker"
```

Then run `yarn dev` for hot reloading during development.
