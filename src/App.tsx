import { useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import LoginPage from './pages/LoginPage'
import MainLayout from './components/layout/MainLayout'
import DashboardPage from './pages/DashboardPage'
import RFIDActionPage from './pages/RFIDActionPage'
import LaundryPage from './pages/LaundryPage'
import RewashPage from './pages/RewashPage'
import RegisterTagsPage from './pages/RegisterTagsPage'
import ReaderSettingsPage from './pages/ReaderSettingsPage'
import StatusDetailPage from './pages/StatusDetailPage'
import RoomDetailPage from './pages/RoomDetailPage'
import RoomsPage from './pages/RoomsPage'
import TagLookupPage from './pages/TagLookupPage'
import RecordPage from './pages/RecordPage'
import KirimKembaliPage from './pages/KirimKembaliPage'
import ActivityPage from './pages/ActivityPage'
import ProfilePage from './pages/ProfilePage'
import BrandingLogoPage from './pages/BrandingLogoPage'
import PrintPrompt from './components/print/PrintPrompt'
import { useAuth } from './store/auth'
import { useAppConfig } from './store/appConfig'

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  if (!user) return <Navigate to="/login" replace />
  return children
}

export default function App() {
  const user = useAuth((s) => s.user)
  const loadConfig = useAppConfig((s) => s.load)
  useEffect(() => {
    if (!user) return
    void loadConfig()
    const onFocus = () => {
      void loadConfig(true)
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [user, loadConfig])

  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <MainLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="rfid-action" element={<RFIDActionPage />} />
          <Route path="laundry/:mode" element={<LaundryPage />} />
          <Route path="rewash" element={<RewashPage />} />
          <Route path="register-tags" element={<RegisterTagsPage />} />
          <Route path="reader-settings" element={<ReaderSettingsPage />} />
          <Route path="status/:statusCode" element={<StatusDetailPage />} />
          <Route path="rooms" element={<RoomsPage />} />
          <Route path="rooms/:roomId" element={<RoomDetailPage />} />
          <Route path="tag-lookup" element={<TagLookupPage />} />
          <Route path="record" element={<RecordPage />} />
          <Route path="kirim-kembali" element={<KirimKembaliPage />} />
          <Route path="activity" element={<ActivityPage />} />
          <Route path="ai" element={<ActivityPage view="ai" />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="branding-logo" element={<BrandingLogoPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <PrintPrompt />
    </>
  )
}
