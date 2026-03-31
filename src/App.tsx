import './App.css';
import Dashboard from './components/Dashboard';
import { useWebSocket } from './hooks/useWebSocket';

const WS_URL = `ws://${window.location.hostname}:${window.location.port}/ws`;

function App() {
  const ws = useWebSocket(WS_URL);

  return (
    <Dashboard
      sessions={ws.sessions}
      isConnected={ws.isConnected}
      onCreateSession={ws.createSession}
      onSendMessage={ws.sendMessage}
      onFork={ws.forkSession}
      onRemoveSession={ws.removeSession}
    />
  );
}

export default App;
