import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { DataProvider } from './state/DataContext';
import Home from './pages/Home';
import Members from './pages/Members';
import Days from './pages/Days';
import DayDetail from './pages/DayDetail';
import ShiftEdit from './pages/ShiftEdit';
import Share from './pages/Share';
import Records from './pages/Records';
import Stats from './pages/Stats';
import MemberDetail from './pages/MemberDetail';
import SettingsPage from './pages/Settings';

export default function App() {
  return (
    <HashRouter>
      <DataProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="members" element={<Members />} />
            <Route path="days" element={<Days />} />
            <Route path="days/:dayId" element={<DayDetail />} />
            <Route path="days/:dayId/shift" element={<ShiftEdit />} />
            <Route path="days/:dayId/records" element={<Records />} />
            <Route path="share/:dayId" element={<Share />} />
            <Route path="stats" element={<Stats />} />
            <Route path="stats/:memberId" element={<MemberDetail />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </DataProvider>
    </HashRouter>
  );
}
