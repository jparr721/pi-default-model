# pi-default-model

`pi-default-model` adds a `/default-model` command to [Pi](https://pi.dev): a searchable list of your available models that writes the one you pick to `settings.json` as the model every new session starts with.

Pi's built-in `/model` changes the model of the running session only. This package changes the persisted default, so you no longer edit `~/.pi/agent/settings.json` by hand.

## Requirements and installation

- Node.js 22.19.0 or newer.
- Pi 1.12.0, which this release is validated against.

Pi packages execute code with the same system access as Pi. Review this repository, especially [`src/index.ts`](src/index.ts) and [`src/default-model-store.ts`](src/default-model-store.ts), before installing it.

Install the pinned v0.1.0 tag:

```bash
pi install git:github.com/jparr721/pi-default-model@v0.1.0
```

Pinned Git packages are not advanced by `pi update --extensions`. To update, inspect the new tag or commit and install that explicit ref:

```bash
pi install git:github.com/jparr721/pi-default-model@NEW_TAG_OR_COMMIT
```

Remove the configured package with:

```bash
pi remove git:github.com/jparr721/pi-default-model@v0.1.0
```

For a one-off local test without changing Pi settings:

```bash
pi -e /path/to/pi-default-model
```

## Usage

```text
/default-model                       Search all available models, press enter to set the default
/default-model show                  Print the configured default without opening the list
/default-model openai-codex/gpt-5.2-codex   Set the default directly
/default-model --session             Also switch the current session to the picked model
```

The list shows only models whose provider has usable credentials (the same set `/model` offers). Type to fuzzy-search on provider, model id, or display name. The current session model sorts first and is marked `✓`; the configured default is marked `· default`.

Setting a default affects **new** sessions. The running session keeps its model unless you pass `--session`, which is deliberate: it makes `/default-model` a different tool from `/model` rather than a duplicate of it.

## What it writes

`defaultProvider` and `defaultModel` in your Pi settings file. Writes go through Pi's own settings manager, so the file keeps its lock, formatting, and every other key. The command reads the file back and reports an error instead of claiming success when the value did not persist.

Pi documents the same setting as `Ctrl+S` inside `/model`. This package exists to make that a first-class, searchable command with an explicit default-only mode.

## Development

```bash
npm ci
npm run check
npm run pack:check
npm test
```

The package smoke test packs the release, installs it with Pi and its peers in a temporary npm project, then uses Pi's extension discovery to verify the `/default-model` command loads without a model call.

## License

MIT
