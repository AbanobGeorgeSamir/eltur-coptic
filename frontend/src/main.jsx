import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

const rootNode = document.getElementById('root')
const app = <StrictMode><App /></StrictMode>
if (rootNode.hasChildNodes() && rootNode.dataset.prerenderPath === window.location.pathname) {
  hydrateRoot(rootNode, app)
} else {
  rootNode.replaceChildren()
  createRoot(rootNode).render(app)
}
