import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { X, CheckCircle, AlertCircle, Info } from 'lucide-react';

const ToastContext = createContext();

// eslint-disable-next-line react-refresh/only-export-components
export const useToast = () => useContext(ToastContext);

export const ToastProvider = ({ children }) => {
    const [toasts, setToasts] = useState([]);
    const nextIdRef = useRef(1);
    const timersRef = useRef(new Map());

    const removeToast = useCallback((id) => {
        const timer = timersRef.current.get(id);
        if (timer) {
            clearTimeout(timer);
            timersRef.current.delete(id);
        }
        setToasts(prev => prev.filter(t => t.id !== id));
    }, []);

    const addToast = useCallback((message, type = 'info') => {
        const id = nextIdRef.current++;
        setToasts(prev => [...prev, { id, message, type }]);
        const timer = setTimeout(() => removeToast(id), 3500);
        timersRef.current.set(id, timer);
    }, [removeToast]);

    useEffect(() => {
        const timers = timersRef.current;
        return () => {
            timers.forEach((timer) => clearTimeout(timer));
            timers.clear();
        };
    }, []);

    return (
        <ToastContext.Provider value={{ addToast }}>
            {children}
            <div className="toast-container" role="status" aria-live="polite" aria-atomic="false">
                {toasts.map(toast => (
                    <div key={toast.id} className="toast-item" style={{
                        borderLeft: `5px solid ${toast.type === 'success' ? 'hsl(var(--success))' : toast.type === 'error' ? 'hsl(var(--danger))' : 'hsl(var(--primary))'}`
                    }}>
                        {toast.type === 'success' && <CheckCircle size={20} color="hsl(var(--success))" />}
                        {toast.type === 'error' && <AlertCircle size={20} color="hsl(var(--danger))" />}
                        {toast.type === 'info' && <Info size={20} color="hsl(var(--primary))" />}

                        <span style={{ flex: 1, fontWeight: 500 }}>{toast.message}</span>

                        <button
                            type="button"
                            onClick={() => removeToast(toast.id)}
                            aria-label="Dismiss notification"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'hsl(var(--text-muted))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        >
                            <X size={16} />
                        </button>
                    </div>
                ))}
            </div>
        </ToastContext.Provider>
    );
};
