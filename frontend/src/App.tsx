import { BrowserRouter, Route, Routes } from 'react-router'

import { AuthProvider } from './auth/AuthContext'
import { Layout } from './components/Layout'
import { ToastProvider } from './components/Toasts'
import { CatalogueProvider } from './lib/catalogue'
import { AdminActivity } from './pages/admin/AdminActivity'
import { AdminFishForm } from './pages/admin/AdminFishForm'
import { AdminFishList } from './pages/admin/AdminFishList'
import { AdminImport } from './pages/admin/AdminImport'
import { AdminLayout } from './pages/admin/AdminLayout'
import { AdminSuggestions } from './pages/admin/AdminSuggestions'
import { AdminUsers } from './pages/admin/AdminUsers'
import { Account } from './pages/Account'
import { Catalogue } from './pages/Catalogue'
import { FishPage } from './pages/FishPage'
import { Home } from './pages/Home'
import { Privacy, Terms } from './pages/Legal'
import { NewTank, NotFound } from './pages/Misc'
import { MyTanks } from './pages/MyTanks'
import { OtherCatalogue } from './pages/OtherCatalogue'
import { SharedTank } from './pages/SharedTank'
import { NewTankGuide } from './pages/NewTankGuide'
import { TankDiary } from './pages/TankDiary'
import { TankWorkspace } from './pages/TankWorkspace'

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <CatalogueProvider>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<Home />} />
                <Route path="fish" element={<Catalogue />} />
                <Route path="fish/:id" element={<FishPage />} />
                <Route path="plants" element={<OtherCatalogue key="plant" kind="plant" />} />
                <Route path="shrimp" element={<OtherCatalogue key="shrimp" kind="shrimp" />} />
                <Route path="snails" element={<OtherCatalogue key="snail" kind="snail" />} />
                <Route path="tanks/new" element={<NewTank />} />
                <Route path="tanks/:key" element={<TankWorkspace />} />
                <Route path="tanks/:key/diary" element={<TankDiary />} />
                <Route path="my-tanks" element={<MyTanks />} />
                <Route path="account" element={<Account />} />
                <Route path="shared/:token" element={<SharedTank />} />
                <Route path="guide" element={<NewTankGuide />} />
                <Route path="privacy" element={<Privacy />} />
                <Route path="terms" element={<Terms />} />
                <Route path="*" element={<NotFound />} />
              </Route>
              <Route path="admin" element={<AdminLayout />}>
                <Route index element={<AdminFishList />} />
                <Route path="fish" element={<AdminFishList />} />
                <Route path="review" element={<AdminFishList review />} />
                <Route path="fish/new" element={<AdminFishForm />} />
                <Route path="fish/:id" element={<AdminFishForm />} />
                <Route path="suggestions" element={<AdminSuggestions />} />
                <Route path="import" element={<AdminImport />} />
                <Route path="activity" element={<AdminActivity />} />
                <Route path="users" element={<AdminUsers />} />
              </Route>
            </Routes>
          </CatalogueProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
