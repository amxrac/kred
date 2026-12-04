import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from "react-router";
import { WagmiProvider } from 'wagmi';
import "@tabler/icons-webfont/dist/tabler-icons.min.css";
import { ToastProvider } from "./components/ToastProvider";

import App from './App.tsx'
import { config } from './wagmi.ts'

import './index.css'

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchInterval: 3_000 } },
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <ToastProvider>
            <App />
          </ToastProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </WagmiProvider>
  </React.StrictMode>,
);
