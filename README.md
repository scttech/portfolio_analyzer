<p align="center">
  <img src="docs/logo.png" alt="" width="180">
</p>

# Portfolio Analyzer

Build and compare stock and ETF portfolios. Data stays in your browser's local storage.

> [!WARNING]
> **Not financial advice.** For education and illustration only.

## Run

    npm install
    npm run dev      # local development
    npm test         # unit and screen tests (Vitest, React Testing Library)
    npm run coverage # the same, with a report of what they reach
    npm run build    # production build in dist/

## Prices and dividends

Two free keys, each optional:

- **Massive** (https://massive.com/): prices and dividends for most symbols in a few requests (5 a minute).
  Put it in the app, or `VITE_MASSIVE_KEY` in `.env.local`. Free use is for personal use only.
- **Alpha Vantage**: fund holdings, fees, returns and mutual funds (25 requests a day).

Get an Alpha Vantage key at https://www.alphavantage.co/support/#api-key and paste it into **Settings** (top right).
For local development you can instead put it in `.env.local` (ignored by Git):

    VITE_ALPHA_VANTAGE_KEY=your-key

Only `npm run dev` reads it; production builds leave it out.

Never commit API keys, brokerage exports or backup files.

## Compare two funds

The Compare tab shows two funds side by side: yield, fees, total return, sectors, top holdings and overlap.
A fund not looked up before costs up to 4 of the day's requests; fund details and history are reused for 30 days.

Compare shows the signals for both funds, and how much of each portfolio's income has them.

Holdings with signals are also marked on the Portfolio tab, and the Income calendar and Projections say how much of
the income shown comes from them.

## Dividend growth and cuts

The Dividends tab shows yearly dividends per share for up to ten years, adjusted for splits, and flags cuts.
It costs one request per holding, plus one where payments jump enough that a split needs ruling out.

It also lists safety signals with their reasons: a recent or earlier cut, a yield of 8% or more, a price 20% below
its past-year high (needs history from the Risk tab), dividends lower than five years earlier and a high payout
ratio. Payout ratios are fetched for individual stocks only, one Alpha Vantage request each, reused for 30 days.
Debt and cash flow are not checked.

## Categories

Each holding's category (US stocks, international, bonds and so on) drives the asset allocation, the plan and the
stress test. It is taken, in order, from:

1. what you choose,
2. the built-in list of common funds,
3. a lookup: Massive's kind of security and industry code, and the country and sector Alpha Vantage reports,
4. your "Holdings with no category" setting. Unless you change it, individual stocks count as US stocks
   (international for depositary receipts) and unrecognized funds are left out.

The Categories tab under Holdings shows where each one came from and lists those still to review. **Look up
categories** asks Massive about one symbol per request, five a minute; Fetch everything does it too. A fund is
classified from its name, which does not always say what it holds, so check them.

## Sectors

The Overview shows how your stocks and stock funds divide among the eleven market sectors, and points out any sector
with 25% or more of that money (change the limit in Settings). Funds are split by the sector weights they report (Alpha Vantage). A stock's sector
comes from Alpha Vantage, or roughly from the industry code Massive gives, so a few large companies may land in a
different sector than an index would put them. Bonds and cash are left out. Choose a sector to see what you hold in it, including each fund's slice, and some widely
held sector funds and companies (from your fund family if you set one). They are examples, not recommendations.

**Mixed sector funds:** a fund the lookups describe is split by its sectors, which follow the fund as it changes. For
one they cannot describe, choose **Mixed sector fund** to give it its own slice. The list shows both kinds.

**Not identified** lists the money with no sector. Choose a sector there for a holding, or change a stock's sector in
its sector's list; your choice applies in every portfolio and beats the lookups. Choosing one for a fund puts the
whole fund in that sector.

The Asset allocation chart works the same way: choose a class, on the chart or beside it, to see the holdings in it
and change the category of any of them.

**Rank by weight** replaces the example companies with the ten making up the most of that sector's SPDR fund (XLK,
XLV and so on), which takes one Alpha Vantage request and is reused for 30 days. Weight roughly follows company size;
it is not a measure of popularity or quality.

## What you own and fees

The What you own tab adds up the companies inside your funds with the stocks you hold directly, lists funds that
largely duplicate each other (sharing 40% or more, which you can change in Settings), and totals yearly fund fees. It costs one request per fund, reused for 30 days.

## Target mix

The Plan tab suggests a mix of six categories from your answers, or you can enter your own percentages (they must
add to 100). Whichever is chosen drives the plan, the Add money tab and the drift check on the Overview.

The plan shows dividend safety signals under each example fund, and names any of your stocks with signals when it
would move them into funds.

## Where to put new money

The Add money tab turns an amount into a list of purchases, using the mix from the Plan tab. It only buys, never
sells, and can favor income. It uses saved prices; a fund without one costs 2 requests to look up.

Each purchase shows its dividend safety signals, and a payout ratio if it is a stock. It buys funds unless you pick
one of your own stocks, which are listed once they have a category.

## Account types

Set **Account type** next to the portfolio name: Taxable, Traditional IRA or Roth IRA. It is saved with the portfolio and in backups, and copies and portfolios built from it keep it. It adds a tax note to the summary and Projections, adjusts the tax advice on the Plan tab and shows in Compare. No taxes are calculated.

Use **New current portfolio** to keep each real account separate. When a broker export covers several accounts (Fidelity's "Account Name" column), the import asks which one to load and suggests its type from the name. Account numbers are not saved.

## All accounts

With two or more current portfolios that have holdings, **All accounts** appears at the top of the portfolio list. Every view then works on them added together, and Overview and Portfolio also show a breakdown by account. It is read only: choose an account to edit or import. Where accounts have different prices or dividends for a symbol, a typed figure wins, then the newest. Potential portfolios are not included.

## Yield what-if

Under **Planning**, type or slide the dollar balance of any holding and watch the yield and income move. Enter a target yield to see how much adding to one holding, or to something you do not hold yet, would take to reach it. Your holdings are not changed and nothing is saved. The yield, income and balance stay at the top of the screen as you scroll.

**Suggest balances for me** fills in the balances itself and lists the split: change, balance, share and yearly income for each holding. Aim for a **yearly income** (starting from your Plan tab goal) or a yield. **Add new money** never sells. **Reallocate everything** (income only) shows how to split money from the start, how much it takes and how that compares with what you have; reaching it would mean selling. It favors the highest yield, the best past return or the smallest past swings, within limits on how much may sit in one holding, company or sector (counting what funds hold) and, if you like, a budget for new money. It skips holdings with dividend warnings unless you say otherwise. It uses only what you hold unless you tick **Also consider dividend funds I don't own**, which adds a list you can change, starting with the Plan tab's dividend examples. A fund without a saved price and dividend is left out until you press **Look up**, which uses your Massive and Alpha Vantage keys. It names what it could not check for lack of lookups.

## Finding your way

Each view of each portfolio has its own address, ending in the view's name and the portfolio, such as
`#dividends/…`, so you can bookmark it, and the browser's Back and Forward buttons move between them. Your
portfolios are saved in one browser, so an address naming one only works there; elsewhere it opens the same view of
the first portfolio.

Views are grouped: **Overview**; **Holdings** (Portfolio, Gain and loss, What you own, Data); **Planning** (Plan, Add money,
Projections); and **Analysis** (Income calendar, Income history, Income sources, Dividends, Risk, Stress test, Compare).

**Gain and loss** shows what each holding has made or lost against your average cost, and its yield on cost. It counts price only, not dividends already received or anything sold. **Income sources** shows how much of your dividend income rests on your largest payers, and what you would lose if they cut. The Overview warns when one stock provides 20% or more of it.

## Stress test

**Analysis, Stress test** applies a scenario, or your own changes to stock prices, bond prices, stock dividends and cash interest, and shows the value, income and progress toward your income goal that would result. It can also assume that holdings with dividend warning signs stop paying. The scenarios are round numbers to think with, not forecasts.

## If something breaks

An error in one view shows a message there, and the rest of the app keeps working. If the whole page cannot be drawn, a recovery screen lets you reload, download your saved data, or set it aside and start fresh. The downloaded file restores like a backup.

## Income history

Each month you open the app, it records every current portfolio's value, shares and dividends; the last figures seen in a month are kept. **Analysis, Income history** shows yearly dividend income month by month and splits each change into dividend raises and cuts, and buying and selling, so new money is not mistaken for growth. It cannot fill in months before it started or months you did not open the app. The history is saved with your data and included in backups.

## Fetch everything

Holdings > Data shows what is missing for the symbols in all your portfolios and fetches it in one go: Massive for
prices, dividends and price history, and Alpha Vantage for what is left, up to the day's limit. Run it again another
day to continue, or tick the box to have it carry on each time you open the app.

## Overview

The first tab lists dividend safety signals (from the Dividends tab, recent cuts included), drift from your target mix, overall risk, concentration, duplicate funds, fees and
missing figures, from saved data only. Checks without enough data say so. Overall risk is flagged when your mix has
swung more than VTI, or more than 60% as much if your answers call for caution; it needs history from the Risk tab.

## Range of outcomes

Projections also runs 1,000 random versions of the Middle scenario and shows the middle result with one-in-ten bad and
good ones. Past prices (from the Risk tab) set only how much things swing, not how fast they grow; without them a 15%
yearly swing is assumed. Dividends are assumed to move by about half as much as prices.

## Risk and correlation

The Risk tab uses two years of weekly prices from Massive, plus dividends, to show how much today's mix would have
swung, its worst fall from a high, how that compares with VTI and which holdings move together. The first run takes
one request per symbol at 5 a minute (about 12 minutes for 60 symbols); the history is then reused for 30 days.
Mutual funds are not covered. Two years may not include a serious crash.

## Settings

The **Settings** button at the top right holds the light or dark theme, your API keys, your monthly income goal, a preferred fund family (Fidelity, Vanguard, Schwab, iShares or SPDR) for the example funds, whether to fetch data by itself, and backups.

**Take the tour**, also in Settings, walks through the app with hand-drawn notes, using an example portfolio that is never saved. While nothing has been entered, the app also offers it at the top of the page.

## Backups

Data lives only in the browser. The app asks you to download a backup when you have none, or after you change
holdings or your plan; "Not now" hides the request for a week.

## Deploy

Every push to `main` runs the tests, builds and publishes to
https://scttech.github.io/portfolio_analyzer/

One-time setup on GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
