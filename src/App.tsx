import {Layout} from './components/Layout'
import {HomePage} from './pages/Home'
import {NewTripPage} from './pages/NewTrip'
import {SettingsPage} from './pages/SettingsPage'
import {TripPage} from './pages/TripPage'
import {TripsPage} from './pages/TripsPage'
import {useApp} from './state/store'
export default function App(){const {s}=useApp()
 return <Layout>{s.view==='home'?<HomePage/>:s.view==='new'?<NewTripPage key={s.preset}/>:s.view==='trips'?<TripsPage/>:s.view==='settings'?<SettingsPage/>:<TripPage key={s.id}/>}</Layout>}
