import { createTheme, localStorageColorSchemeManager, Paper } from '@mantine/core';

export const theme = createTheme({
  primaryColor: 'teal',
  defaultRadius: 'md',
  headings: { fontWeight: '700' },
  components: {
    Paper: Paper.extend({ defaultProps: { withBorder: true, p: 'lg', shadow: 'xs' } }),
  },
});

// Prefixed for the same reason as the data keys. index.html reads it too.
export const colorSchemeManager = localStorageColorSchemeManager({ key: 'portfolio-analyzer:color-scheme' });
