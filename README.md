# Portfolio Analyzer

Build and compare stock and ETF portfolios. Data stays in your browser's local storage.

**Not financial advice.** For education and illustration only.

## Run

    npm install
    npm run dev      # local development
    npm test         # unit tests
    npm run build    # production build in dist/

## Prices and dividends

Get a free key at https://www.alphavantage.co/support/#api-key and paste it into the app.
For local development you can instead put it in `.env.local` (ignored by Git):

    VITE_ALPHA_VANTAGE_KEY=your-key

Only `npm run dev` reads it; production builds leave it out.

Never commit API keys, brokerage exports or backup files.

## Deploy

Every push to `main` runs the tests, builds and publishes to
https://scttech.github.io/portfolio_analyzer/

One-time setup on GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
