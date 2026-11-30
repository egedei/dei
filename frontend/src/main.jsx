import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import { AuthProvider } from "./auth/AuthContext.jsx";
import { AiAyarlariProvider } from "./context/AiAyarlariContext.jsx";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <AiAyarlariProvider>
          <App />
        </AiAyarlariProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
