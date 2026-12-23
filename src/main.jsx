import React, { lazy, Suspense } from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './App.css'

// Loaded only on /admin, so visitors don't download the dashboard
const AdminApp = lazy(() => import('./admin/AdminApp'))
const isAdmin = /^\/admin(\/|$)/i.test(window.location.pathname)

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Suspense fallback={null}>
      {isAdmin ? <AdminApp /> : <App />}
    </Suspense>
  </React.StrictMode>
)
