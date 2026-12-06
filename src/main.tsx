import {StrictMode} from 'react'
import {createRoot} from 'react-dom/client'
import 'leaflet/dist/leaflet.css'
import './index.css'
import {Provider} from './state/store'
import App from './App'
createRoot(document.getElementById('root')!).render(<StrictMode><Provider><App/></Provider></StrictMode>)
