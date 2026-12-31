import {
  Container,
  type Focusable,
  getSelectPageIndex,
  Input,
  type KeybindingsManager,
  Spacer,
  Text,
  type TUI,
  truncateToWidth,
} from "@earendil-works/pi-tui";
import { DynamicBorder, type Theme } from "@earendil-works/pi-coding-agent";
import { filterChoices, type ModelChoice, modelKey } from "./model-choices.js";

const MAX_VISIBLE = 10;

export interface DefaultModelPickerOptions {
  readonly choices: readonly ModelChoice[];
  /** `provider::id` of the model new sessions start with. */
  readonly defaultKey: string | undefined;
  /** `provider::id` of the model this session currently uses. */
  readonly currentKey: string | undefined;
}

export type DefaultModelPickerDone = (result: ModelChoice | undefined) => void;

/**
 * Searchable model list. Enter returns the highlighted model; escape clears the
 * search first and cancels on a second press.
 */
export class DefaultModelPicker extends Container implements Focusable {
  readonly capturesViewportInput = true;

  private readonly theme: Theme;
  private readonly tui: TUI;
  private readonly keybindings: KeybindingsManager;
  private readonly done: DefaultModelPickerDone;
  private readonly defaultKey: string | undefined;
  private readonly currentKey: string | undefined;
  private readonly allChoices: readonly ModelChoice[];
  private readonly searchInput: Input;
  private readonly listContainer: Container;
  private readonly detailText: Text;
  private filtered: ModelChoice[];
  private selectedIndex = 0;
  private focusedState = false;

  constructor(
    options: DefaultModelPickerOptions,
    theme: Theme,
    tui: TUI,
    keybindings: KeybindingsManager,
    done: DefaultModelPickerDone,
  ) {
    super();
    this.theme = theme;
    this.tui = tui;
    this.keybindings = keybindings;
    this.done = done;
    this.defaultKey = options.defaultKey;
    this.currentKey = options.currentKey;
    this.allChoices = options.choices;
    this.filtered = [...options.choices];
    this.selectedIndex = this.indexOfKey(this.currentKey) ?? this.indexOfKey(this.defaultKey) ?? 0;

    this.addChild(new DynamicBorder((text) => theme.fg("accent", text)));
    this.addChild(new Spacer(1));
    this.addChild(new Text(theme.fg("accent", theme.bold("Default model")), 0, 0));

    this.searchInput = new Input({ placeholder: "search models" });
    this.addChild(this.searchInput);
    this.addChild(new Spacer(1));

    this.listContainer = new Container();
    this.addChild(this.listContainer);
    this.addChild(new Spacer(1));

    this.detailText = new Text("", 0, 0);
    this.addChild(this.detailText);
    this.addChild(
      new Text(theme.fg("dim", "  ↑↓ move · enter set default · esc clear/cancel"), 0, 0),
    );
    this.addChild(new DynamicBorder((text) => theme.fg("accent", text)));

    this.renderList();
  }

  get focused(): boolean {
    return this.focusedState;
  }

  set focused(value: boolean) {
    this.focusedState = value;
    this.searchInput.focused = value;
  }

  override render(width: number): readonly string[] {
    return super.render(width).map((line) => truncateToWidth(line, width));
  }

  handleInput(keyData: string): void {
    const pageIndex = getSelectPageIndex(
      this.keybindings,
      keyData,
      this.selectedIndex,
      this.filtered.length,
      MAX_VISIBLE,
    );

    if (this.keybindings.matches(keyData, "tui.select.up") && this.filtered.length > 0) {
      this.selectedIndex =
        this.selectedIndex === 0 ? this.filtered.length - 1 : this.selectedIndex - 1;
      this.renderList();
    } else if (this.keybindings.matches(keyData, "tui.select.down") && this.filtered.length > 0) {
      this.selectedIndex =
        this.selectedIndex === this.filtered.length - 1 ? 0 : this.selectedIndex + 1;
      this.renderList();
    } else if (pageIndex !== undefined) {
      this.selectedIndex = pageIndex;
      this.renderList();
    } else if (this.keybindings.matches(keyData, "tui.select.confirm")) {
      const selected = this.filtered[this.selectedIndex];
      if (selected) this.done(selected);
    } else if (this.keybindings.matches(keyData, "tui.select.cancel")) {
      if (this.searchInput.getValue()) {
        this.searchInput.setValue("");
        this.applyFilter();
      } else {
        this.done(undefined);
      }
    } else {
      const before = this.searchInput.getValue();
      this.searchInput.handleInput(keyData);
      if (this.searchInput.getValue() !== before) this.applyFilter();
    }

    this.tui.requestRender();
  }

  private applyFilter(): void {
    this.filtered = filterChoices(this.allChoices, this.searchInput.getValue());
    this.selectedIndex = 0;
    this.renderList();
  }

  private indexOfKey(key: string | undefined): number | undefined {
    if (!key) return undefined;
    const index = this.allChoices.findIndex((choice) => modelKey(choice) === key);
    return index >= 0 ? index : undefined;
  }

  private renderList(): void {
    this.listContainer.clear();
    const startIndex = Math.max(
      0,
      Math.min(
        this.selectedIndex - Math.floor(MAX_VISIBLE / 2),
        this.filtered.length - MAX_VISIBLE,
      ),
    );
    const endIndex = Math.min(startIndex + MAX_VISIBLE, this.filtered.length);

    for (let index = startIndex; index < endIndex; index += 1) {
      const choice = this.filtered[index];
      if (!choice) continue;
      this.listContainer.addChild(
        new Text(this.renderRow(choice, index === this.selectedIndex), 0, 0),
      );
    }

    if (startIndex > 0 || endIndex < this.filtered.length) {
      this.listContainer.addChild(
        new Text(
          this.theme.fg("muted", `  (${this.selectedIndex + 1}/${this.filtered.length})`),
          0,
          0,
        ),
      );
    }

    if (this.filtered.length === 0) {
      this.listContainer.addChild(
        new Text(
          this.theme.fg("muted", "  No matching models. Run /login to add a provider."),
          0,
          0,
        ),
      );
    }

    const selected = this.filtered[this.selectedIndex];
    this.detailText.setText(
      selected ? this.theme.fg("muted", `  ${selected.detail}`) : this.theme.fg("dim", ""),
    );
    this.listContainer.invalidate();
  }

  private renderRow(choice: ModelChoice, selected: boolean): string {
    const key = modelKey(choice);
    const cursor = selected ? this.theme.fg("accent", "→ ") : "  ";
    const current = key === this.currentKey ? this.theme.fg("accent", "✓ ") : "  ";
    const id = selected ? this.theme.fg("accent", choice.id) : choice.id;
    const name =
      choice.name && choice.name !== choice.id ? this.theme.fg("muted", ` (${choice.name})`) : "";
    const provider = this.theme.fg("muted", ` [${choice.provider}]`);
    const badge = key === this.defaultKey ? this.theme.fg("success", " · default") : "";
    return `${cursor}${current}${id}${name}${provider}${badge}`;
  }
}
