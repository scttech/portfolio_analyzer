import { MantineProvider } from '@mantine/core';
import { ModalsProvider } from '@mantine/modals';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import { colorSchemeManager, theme } from './theme';
import '@mantine/core/styles.css';
import '@mantine/charts/styles.css';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MantineProvider theme={theme} colorSchemeManager={colorSchemeManager} defaultColorScheme="auto">
      <ErrorBoundary whole>
        <ModalsProvider>
          <App />
        </ModalsProvider>
      </ErrorBoundary>
    </MantineProvider>
  </StrictMode>,
);
