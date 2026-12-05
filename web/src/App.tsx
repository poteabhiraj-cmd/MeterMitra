import { createContext, useContext, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ApiKeysCornerWidget } from './components/ApiKeysCornerWidget';
import { DriverCardModal } from './components/DriverCardModal';
import { Layout } from './components/Layout';
import { TripProvider } from './context/TripContext';
import { getBrowserMapsKey, saveSessionBrowserMapsKey } from './lib/mapsService';
import { ComplaintPage } from './pages/ComplaintPage';
import { FareCheckPage } from './pages/FareCheckPage';
import { RecordEvidencePage } from './pages/RecordEvidencePage';
import { SharedRoutePage } from './pages/SharedRoutePage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

export const MapsAuthContext = createContext<{
  mapsAuthError: boolean;
}>({ mapsAuthError: false });

export function useMapsAuth() {
  return useContext(MapsAuthContext);
}

export function App() {
  const [mapsBrowserKey, setMapsBrowserKey] = useState(() => getBrowserMapsKey());
  const [mapsAuthError, setMapsAuthError] = useState(false);

  useEffect(() => {
    const win = window as unknown as { gm_authFailure?: () => void };
    win.gm_authFailure = () => {
      saveSessionBrowserMapsKey('');
      setMapsAuthError(true);
    };
    return () => {
      delete win.gm_authFailure;
    };
  }, []);

  const routerTree = (
    <MapsAuthContext.Provider value={{ mapsAuthError }}>
      <TripProvider>
        <BrowserRouter>
          <ScrollToTop />
          <Routes>
            <Route
              path="/"
              element={
                <Layout>
                  <FareCheckPage />
                </Layout>
              }
            />
            <Route
              path="/shared"
              element={
                <Layout>
                  <SharedRoutePage />
                </Layout>
              }
            />
            <Route path="/record" element={<RecordEvidencePage />} />
            <Route
              path="/complaint"
              element={
                <Layout>
                  <ComplaintPage />
                </Layout>
              }
            />
          </Routes>
          <DriverCardModal />
          <ApiKeysCornerWidget
            onBrowserMapsKeyUpdated={(nextKey) => {
              setMapsAuthError(false);
              setMapsBrowserKey(nextKey);
            }}
          />
        </BrowserRouter>
      </TripProvider>
    </MapsAuthContext.Provider>
  );

  if (!mapsBrowserKey || mapsAuthError) {
    return routerTree;
  }

  return (
    <APIProvider
      apiKey={mapsBrowserKey}
      onError={() => setMapsAuthError(true)}
    >
      {routerTree}
    </APIProvider>
  );
}

export default App;
