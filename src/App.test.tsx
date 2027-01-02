// @vitest-environment jsdom
// What the app does with its saved portfolios.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY } from './lib/storage';
import type { AppData } from './lib/types';
import { catchDownloads, chooseFile, holding, pageText, saveCacheFixture, show } from './test/render';

const data: AppData = {
  version: 1,
  profile: { targetSource: 'own', target: { us: 100 }, lumpSum: 1000 },
  portfolios: [
    { id: 'a', name: 'Mine', kind: 'current', account: 'ira', updatedAt: '', holdings: [holding('VTI', 20, 300, 3), holding('KO', 10, 70, 2.1)] },
    { id: 'b', name: 'Other', kind: 'potential', updatedAt: '', holdings: [holding('KO', 1, 70, 2.1)] },
  ],
};
const saved = (): AppData => JSON.parse(localStorage.getItem(STORAGE_KEY)!);
const added = () => saved().portfolios[2];

async function open(group: string, tab: string, start: AppData | string = data) {
  localStorage.setItem(STORAGE_KEY, typeof start === 'string' ? start : JSON.stringify(start));
  saveCacheFixture({ VTI: { price: 310, priceAsOf: '2099-01-01', priceFetchedAt: '2099-01-01' } });
  // The app reads storage as it loads, so load it afresh.
  vi.resetModules();
  const { default: App } = await import('./App');
  const ui = show(<App />);
  await ui.user.click(screen.getByRole('radio', { name: group }));
  await ui.user.click(await screen.findByRole('tab', { name: tab }));
  return ui;
}

describe('the app', () => {
  it('sets a category on a symbol in every portfolio', async () => {
    const { user } = await open('Planning', 'Plan');
    await user.click(screen.getByRole('button', { name: /Holding categories/ }));
    await user.selectOptions(await screen.findByRole('combobox', { name: 'KO' }, { timeout: 5000 }), 'dividend');
    expect(saved().portfolios.map((p) => p.holdings.find((h) => h.symbol === 'KO')!.category)).toEqual(['dividend', 'dividend']);
    await user.selectOptions(screen.getByRole('combobox', { name: 'KO' }), '');
    expect(saved().portfolios[0].holdings[1].category).toBeUndefined();
  });

  it('marks a symbol as a stock in every portfolio', async () => {
    const { user } = await open('Planning', 'Plan');
    await user.click(screen.getByRole('button', { name: /Individual stocks/ }));
    await user.click(await screen.findByRole('checkbox', { name: 'KO' }, { timeout: 5000 }));
    expect(saved().portfolios.map((p) => p.holdings.find((h) => h.symbol === 'KO')!.stock)).toEqual([false, false]);
  });

  const nameIt = async (user: Awaited<ReturnType<typeof open>>['user']) => {
    await user.click(screen.getByRole('button', { name: 'Create potential portfolio' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saved().portfolios).toHaveLength(3));
  };

  it('creates a portfolio from the plan', async () => {
    const { user } = await open('Planning', 'Plan');
    await nameIt(user);
    expect(added()).toMatchObject({ name: 'My target mix', kind: 'potential', account: 'ira' });
    expect(added().holdings).toMatchObject([{ symbol: 'VTI', price: 310 }]);
    expect(screen.getByRole('tab', { name: 'Portfolio' }).getAttribute('aria-selected')).toBe('true');
  });

  it('creates a portfolio with new purchases', async () => {
    const { user } = await open('Planning', 'Add money');
    await screen.findByRole('heading', { name: 'What to buy' });
    await nameIt(user);
    expect(added()).toMatchObject({ name: 'Mine + new money', kind: 'potential', account: 'ira' });
    expect(added().holdings.find((h) => h.symbol === 'VTI')).toMatchObject({ price: 310 });
    expect(added().holdings.find((h) => h.symbol === 'VTI')!.shares).toBeGreaterThan(20);
  });

  it('copies, renames and deletes a portfolio', async () => {
    const { user } = await open('Holdings', 'Portfolio');
    await user.click(screen.getByRole('button', { name: 'Copy as potential' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(added()).toMatchObject({ name: 'Mine (idea)', account: 'ira' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(saved().portfolios).toHaveLength(2));
  });
});

describe("the portfolio view", () => {
  const holdingsOf = (i = 0) => saved().portfolios[i].holdings.map((h) => h.symbol);
  const choose = (id: string) => fireEvent.change(screen.getByRole("combobox", { name: "Portfolio" }), { target: { value: id } });
  const two: AppData = {
    version: 1,
    portfolios: [data.portfolios[0], { ...data.portfolios[1], kind: "current" }],
  };

  it("adds, edits and removes holdings", async () => {
    const { user } = await open("Holdings", "Portfolio");
    await user.type(screen.getByRole("textbox", { name: "Symbol" }), "SCHD");
    await user.type(screen.getByRole("textbox", { name: "Shares (dollars for cash)" }), "4{Enter}");
    expect(holdingsOf()).toEqual(["VTI", "KO", "SCHD"]);
    const price = screen.getByRole("textbox", { name: "Price for SCHD" });
    fireEvent.change(price, { target: { value: "25" } });
    fireEvent.blur(price);
    expect(saved().portfolios[0].holdings[2].price).toBe(25);
    await user.click(screen.getByRole("button", { name: "Remove SCHD" }));
    expect(holdingsOf()).toEqual(["VTI", "KO"]);
  });

  it("imports a file into the open portfolio, with saved prices", async () => {
    const { user } = await open("Holdings", "Portfolio");
    await chooseFile(user, "p.csv", "Symbol,Quantity\nVTI,7\n");
    await user.click(await screen.findByRole("button", { name: "Replace holdings" }));
    expect(saved().portfolios[0].holdings).toMatchObject([{ symbol: "VTI", shares: 7, price: 310 }]);
    expect(holdingsOf(1)).toEqual(["KO"]);
  });

  it("changes the account type, name and set of portfolios", async () => {
    const { user } = await open("Holdings", "Portfolio");
    fireEvent.change(screen.getByRole("combobox", { name: "Account type" }), { target: { value: "roth" } });
    expect(saved().portfolios[0].account).toBe("roth");
    await user.click(screen.getByRole("button", { name: "Rename" }));
    const name = within(await screen.findByRole("dialog")).getByRole("textbox", { name: "Name" });
    await user.clear(name);
    await user.type(name, "Renamed{Enter}");
    await waitFor(() => expect(saved().portfolios[0].name).toBe("Renamed"));
    await user.click(screen.getByRole("button", { name: "New current portfolio" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(added()).toMatchObject({ name: "My account", kind: "current", holdings: [] }));
    await user.click(screen.getByRole("button", { name: "New potential portfolio" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved().portfolios).toHaveLength(4));
  });

  it("shows all accounts together, read only, and opens one from there", async () => {
    const { user } = await open("Holdings", "Portfolio", two);
    choose("all-accounts");
    expect(screen.getByRole("heading", { name: "Holdings in all accounts" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add holding" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Other" }));
    expect(screen.getByRole("button", { name: "Add holding" })).toBeTruthy();
  });

  it("downloads a potential portfolio and a backup", async () => {
    const { user } = await open("Holdings", "Portfolio");
    const files = catchDownloads();
    choose("b");
    await user.click(screen.getByRole("button", { name: "Download CSV" }));
    await user.click(screen.getByRole("button", { name: "Settings" }));
    await user.click(await screen.findByRole("button", { name: "Download backup" }));
    expect(files.map((f) => f.name.split("-")[0])).toEqual(["other", "portfolio"]);
    expect(pageText()).toContain("Last backup: ");
  });

  it("reminds you to back up until you do, or put it off", async () => {
    const { user } = await open("Holdings", "Portfolio");
    await user.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.queryByText("You have no backup yet")).toBeNull();
    localStorage.removeItem("portfolio-analyzer:backup");
  });

  it("restores a backup", async () => {
    const { user } = await open("Holdings", "Portfolio");
    const other: AppData = { version: 1, portfolios: [{ ...data.portfolios[1], name: "From file" }] };
    await user.click(screen.getByRole("button", { name: "Settings" }));
    await screen.findByRole("button", { name: "Restore from backup" });
    await chooseFile(user, "b.json", JSON.stringify(other), 1);
    await user.click(await screen.findByRole("button", { name: "Restore" }));
    await waitFor(() => expect(saved().portfolios.map((p) => p.name)).toEqual(["From file"]));
    expect(screen.queryByText("You have no backup yet")).toBeNull();
  });

  it("takes up changes saved by another tab", async () => {
    await open("Holdings", "Portfolio");
    const other: AppData = { version: 1, portfolios: [{ ...data.portfolios[0], name: "Elsewhere" }] };
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY, newValue: JSON.stringify(other) })));
    expect(screen.getByRole("combobox", { name: "Portfolio" }).textContent).toContain("Elsewhere");
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY, newValue: "junk" })));
    expect(screen.getByRole("combobox", { name: "Portfolio" }).textContent).toContain("Elsewhere");
  });

  it("warns about saved data it cannot read", async () => {
    await open("Holdings", "Portfolio", "{broken");
    expect(pageText()).toContain("Saved data could not be read.");
  });
});

describe("every view", () => {
  it("opens", async () => {
    const { user } = await open("Holdings", "Portfolio");
    const views: [string, string[]][] = [
      ["Holdings", ["Gain and loss", "What you own", "Data"]],
      ["Planning", ["Yield what-if", "Projections"]],
      ["Analysis", ["Income calendar", "Income history", "Income sources", "Dividends", "Risk", "Stress test", "Compare"]],
    ];
    for (const [group, tabs] of views) {
      await user.click(screen.getByRole("radio", { name: group }));
      for (const tab of tabs) {
        await user.click(screen.getByRole("tab", { name: tab }));
        const panel = screen.getByRole("tabpanel", { name: tab });
        await waitFor(() => expect(within(panel).queryByText("Loading…")).toBeNull(), { timeout: 10_000 });
        expect(panel.textContent).not.toBe("");
      }
    }
    await user.click(screen.getByRole("radio", { name: "Overview" }));
    expect(screen.getByRole("tabpanel").textContent).not.toBe("");
  });
});

describe("income history", () => {
  it("records this month for current portfolios and follows edits", async () => {
    const { user } = await open("Holdings", "Portfolio");
    const month = new Date().toLocaleDateString("en-CA").slice(0, 7);
    expect(saved().portfolios[0].history).toMatchObject([{ holdings: [["VTI", 20, 3], ["KO", 10, 2.1]] }]);
    expect(saved().portfolios[0].history![0].date.startsWith(month)).toBe(true);
    expect(saved().portfolios[1].history).toBeUndefined();
    await user.click(screen.getByRole("button", { name: "Remove KO" }));
    expect(saved().portfolios[0].history).toMatchObject([{ holdings: [["VTI", 20, 3]] }]);
    await user.click(screen.getByRole("radio", { name: "Analysis" }));
    await user.click(screen.getByRole("tab", { name: "Income history" }));
    await screen.findByText(/is recorded so far, at \$60\.00/);
  });
});

describe("a view that fails", () => {
  it("leaves the other views working", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.doMock("./components/Overview", () => ({
      default: () => {
        throw new Error("overview broke");
      },
    }));
    try {
      // With holdings saved, the app opens on the overview.
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      vi.resetModules();
      const { default: App } = await import("./App");
      const { user } = show(<App />);
      await screen.findByText("This view ran into a problem");
      await user.click(screen.getByRole("radio", { name: "Holdings" }));
      await screen.findByRole("tab", { name: "Portfolio" });
      expect(screen.queryByText("This view ran into a problem")).toBeNull();
      expect(screen.getAllByText("KO").length).toBeGreaterThan(0);
    } finally {
      vi.doUnmock("./components/Overview");
      vi.restoreAllMocks();
    }
  });
});

describe("settings", () => {
  it("saves a key that the views notice, and preferences", async () => {
    const { user } = await open("Holdings", "Portfolio");
    await user.click(screen.getByRole("button", { name: "Add a key in Settings" }));
    await user.type(await screen.findByLabelText("Massive API key"), "abc");
    await user.click(screen.getByRole("button", { name: "Save Massive key" }));
    expect(localStorage.getItem("portfolio-analyzer:massive-key")).toBe("abc");
    // The Portfolio view behind the panel now offers the lookup.
    expect(screen.queryByText("Looking these up needs a free API key.")).toBeNull();

    const panel = within(screen.getByRole("dialog"));
    await user.type(panel.getByLabelText("Monthly dividend income you want"), "250");
    await user.selectOptions(panel.getByLabelText("Example funds from"), "fidelity");
    expect(saved().profile).toMatchObject({ incomeTarget: 250, provider: "fidelity" });

    const box = screen.getByRole("checkbox", { name: /Fetch everything by itself/ });
    await user.click(box);
    expect(localStorage.getItem("portfolio-analyzer:auto-fetch")).toBe("yes");
    await user.click(box);
    expect(localStorage.getItem("portfolio-analyzer:auto-fetch")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Forget Massive key" }));
    expect(localStorage.getItem("portfolio-analyzer:massive-key")).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Dark theme" }));
    expect((screen.getByRole("radio", { name: "Dark theme" }) as HTMLInputElement).checked).toBe(true);
  });
});

describe("the tour", () => {
  it("runs on an example and leaves your data and place as they were", async () => {
    const { user } = await open("Holdings", "Portfolio");
    const before = localStorage.getItem(STORAGE_KEY);
    await user.click(screen.getByRole("button", { name: "Settings" }));
    await user.click(await screen.findByRole("button", { name: "Take the tour" }));
    await screen.findByText("Step 1 of 10");
    expect(screen.getByRole("combobox", { name: "Portfolio" }).textContent).toContain("Example portfolio");
    expect(screen.queryByText("You have no backup yet")).toBeNull();
    for (let i = 2; i <= 10; i++) {
      await user.click(screen.getByRole("button", { name: "Next →" }));
      await screen.findByText(`Step ${i} of 10`);
    }
    await user.click(screen.getByRole("button", { name: "Finish" }));
    expect(screen.queryByText("Step 10 of 10")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Portfolio" }).textContent).not.toContain("Example");
    expect(screen.getByRole("tab", { name: "Portfolio" }).getAttribute("aria-selected")).toBe("true");
    expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
  });
});

describe("the tour offer", () => {
  const empty: AppData = { version: 1, portfolios: [{ ...data.portfolios[0], holdings: [] }] };
  const offer = () => screen.queryByText("New here? Take the tour");

  it("appears while nothing is entered, and not again once the tour is taken", async () => {
    const { user } = await open("Holdings", "Portfolio", empty);
    await user.click(screen.getByRole("button", { name: "Start the tour" }));
    await screen.findByText("Step 1 of 10");
    expect(offer()).toBeNull();
    await user.click(screen.getByRole("button", { name: "End the tour" }));
    expect(offer()).toBeNull();
  });

  it("can be turned down", async () => {
    const { user } = await open("Holdings", "Portfolio", empty);
    await user.click(screen.getByRole("button", { name: "No thanks" }));
    expect(offer()).toBeNull();
    expect(localStorage.getItem("portfolio-analyzer:tour-offer")).toBe("answered");
  });

  it("stays away once there are holdings", async () => {
    await open("Holdings", "Portfolio");
    expect(offer()).toBeNull();
  });
});

describe('addresses', () => {
  const selected = (name: string) => screen.getByRole('tab', { name }).getAttribute('aria-selected');
  const start = async (hash: string) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    window.history.replaceState(null, '', hash || '/');
    vi.resetModules();
    const { default: App } = await import('./App');
    return show(<App />);
  };

  it('opens the view named in the address', async () => {
    await start('#gains');
    expect(selected('Gain and loss')).toBe('true');
  });

  it('names each view in the address, and follows it when it changes', async () => {
    const { user } = await start('');
    expect(location.hash).toBe('#overview/a');
    await user.click(screen.getByRole('radio', { name: 'Holdings' }));
    expect(location.hash).toBe('#portfolio/a');
    act(() => window.history.back());
    await waitFor(() => expect(location.hash).toBe('#overview/a'));
    await waitFor(() => expect((screen.getByRole('radio', { name: 'Overview' }) as HTMLInputElement).checked).toBe(true));
  });

  it('opens and names the portfolio as well', async () => {
    await start('#gains/b');
    const picker = screen.getByRole('combobox', { name: 'Portfolio' }) as HTMLSelectElement;
    expect(picker.value).toBe('b');
    fireEvent.change(picker, { target: { value: 'a' } });
    expect(location.hash).toBe('#gains/a');
    act(() => window.history.back());
    await waitFor(() => expect(picker.value).toBe('b'));
  });

  it('shows the first portfolio for one that is not there', async () => {
    await start('#gains/deleted');
    expect(location.hash).toBe('#gains/a');
  });

  it('ignores a name it does not know', async () => {
    await start('#nowhere');
    expect(location.hash).toBe('#overview/a');
  });
});
