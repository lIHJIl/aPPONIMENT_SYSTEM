import React, { createContext, useContext, useReducer, useEffect, useState, useCallback, useMemo, useRef } from 'react';

const AppContext = createContext();

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api';

const initialState = {
    doctors: [],
    patients: [],
    appointments: [],
    clinicSettings: {
        name: 'MediCare Clinic',
        workingHoursStart: '09:00',
        workingHoursEnd: '17:00',
        breakStart: '13:00',
        breakEnd: '14:00'
    }
};

const reducer = (state, action) => {
    switch (action.type) {
        case 'SET_INITIAL_DATA':
            return { ...state, ...action.payload };

        case 'ADD_DOCTOR':
            return { ...state, doctors: [...state.doctors, action.payload] };
        case 'UPDATE_DOCTOR':
            return {
                ...state,
                doctors: state.doctors.map(doc => doc.id === action.payload.id ? action.payload : doc)
            };
        case 'DELETE_DOCTOR':
            return {
                ...state,
                doctors: state.doctors.filter(doc => doc.id !== action.payload)
            };

        case 'ADD_PATIENT':
            return { ...state, patients: [...state.patients, action.payload] };
        case 'UPDATE_PATIENT':
            return {
                ...state,
                patients: state.patients.map(p => p.id === action.payload.id ? action.payload : p)
            };
        case 'DELETE_PATIENT':
            return {
                ...state,
                patients: state.patients.filter(p => p.id !== action.payload)
            };

        case 'ADD_APPOINTMENT':
            return { ...state, appointments: [...state.appointments, action.payload] };
        case 'UPDATE_APPOINTMENT_STATUS':
            return {
                ...state,
                appointments: state.appointments.map(apt =>
                    apt.id === action.payload.id ? { ...apt, ...action.payload } : apt
                )
            };
        case 'UPDATE_APPOINTMENT':
            return {
                ...state,
                appointments: state.appointments.map(apt =>
                    apt.id === action.payload.id ? { ...apt, ...action.payload } : apt
                )
            };
        case 'DELETE_APPOINTMENT':
            return {
                ...state,
                appointments: state.appointments.filter(apt => apt.id !== action.payload)
            };

        case 'UPDATE_SETTINGS':
            return { ...state, clinicSettings: action.payload };

        default:
            return state;
    }
};

export const AppProvider = ({ children }) => {
    const [state, dispatch] = useReducer(reducer, initialState);
    const [loading, setLoading] = useState(true);

    const [token, setToken] = useState(() => localStorage.getItem('token') || null);
    const [userRole, setUserRole] = useState(() => localStorage.getItem('userRole') || null);
    const [notifications, setNotifications] = useState([]);
    const lastUnreadCountRef = useRef(0);

    const authFetch = useCallback((url, options = {}) => {
        const headers = { ...options.headers };
        if (token) headers['Authorization'] = `Bearer ${token}`;
        return fetch(url, { ...options, headers });
    }, [token]);

    const fetchData = useCallback(async (signal) => {
        try {
            setLoading(true);
            const requests = [
                authFetch(`${API_BASE}/doctors`, { signal }),
                authFetch(`${API_BASE}/settings`, { signal }),
                token ? authFetch(`${API_BASE}/appointments`, { signal }) : Promise.resolve(null),
                token && userRole === 'admin' ? authFetch(`${API_BASE}/patients`, { signal }) : Promise.resolve(null)
            ];

            const [doctorsRes, settingsRes, appointmentsRes, patientsRes] = await Promise.all(requests);

            const doctors = doctorsRes && doctorsRes.ok ? await doctorsRes.json() : [];
            const settings = settingsRes && settingsRes.ok ? await settingsRes.json() : initialState.clinicSettings;
            const appointments = appointmentsRes && appointmentsRes.ok ? await appointmentsRes.json() : [];
            const patients = patientsRes && patientsRes.ok ? await patientsRes.json() : [];

            dispatch({
                type: 'SET_INITIAL_DATA',
                payload: {
                    doctors: Array.isArray(doctors) ? doctors : [],
                    patients: Array.isArray(patients) ? patients : [],
                    appointments: Array.isArray(appointments) ? appointments : [],
                    clinicSettings: settings && !settings.error ? settings : initialState.clinicSettings
                }
            });
        } catch (error) {
            if (error.name !== 'AbortError') {
                console.error("Failed to fetch data:", error);
            }
        } finally {
            setLoading(false);
        }
    }, [authFetch, token, userRole]);

    useEffect(() => {
        const controller = new AbortController();
        fetchData(controller.signal);
        return () => controller.abort();
    }, [fetchData]);

    const fetchNotifications = useCallback(async () => {
        if (!token || userRole !== 'patient') {
            setNotifications([]);
            return;
        }
        try {
            const res = await authFetch(`${API_BASE}/notifications`);
            if (res.ok) {
                const rows = await res.json();
                const list = Array.isArray(rows) ? rows : [];
                const newUnread = list.filter(n => !n.is_read).length;
                if (newUnread > lastUnreadCountRef.current) {
                    fetchData();
                }
                lastUnreadCountRef.current = newUnread;
                setNotifications(list);
            }
        } catch {
            // Ignore transient polling errors
        }
    }, [token, userRole, authFetch, fetchData]);

    useEffect(() => {
        if (!token || userRole !== 'patient') {
            setNotifications([]);
            lastUnreadCountRef.current = 0;
            return;
        }
        fetchNotifications();
        const interval = setInterval(() => {
            if (!document.hidden) fetchNotifications();
        }, 30000);
        return () => clearInterval(interval);
    }, [token, userRole, fetchNotifications]);

    const markNotificationRead = useCallback(async (id) => {
        const res = await authFetch(`${API_BASE}/notifications/${id}/read`, { method: 'PUT' });
        if (res.ok) {
            setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: 1 } : n));
        }
    }, [authFetch]);

    const markAllNotificationsRead = useCallback(async () => {
        const res = await authFetch(`${API_BASE}/notifications/read-all`, { method: 'PUT' });
        if (res.ok) {
            setNotifications(prev => prev.map(n => ({ ...n, is_read: 1 })));
        }
    }, [authFetch]);

    // Async Dispatch Wrapper
    const asyncDispatch = useCallback(async (action) => {
        try {
            let response;
            let data;

            switch (action.type) {
                // --- DOCTORS ---
                case 'ADD_DOCTOR':
                    response = await authFetch(`${API_BASE}/doctors`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(action.payload)
                    });
                    data = await response.json();
                    if (response.ok) dispatch({ type: 'ADD_DOCTOR', payload: data }); // content from server with ID
                    return data;

                case 'UPDATE_DOCTOR':
                    response = await authFetch(`${API_BASE}/doctors/${action.payload.id}`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(action.payload)
                    });
                    data = await response.json();
                    if (response.ok) dispatch({ type: 'UPDATE_DOCTOR', payload: data });
                    return data;

                case 'DELETE_DOCTOR':
                    response = await authFetch(`${API_BASE}/doctors/${action.payload}`, { method: 'DELETE' });
                    if (response.ok) dispatch({ type: 'DELETE_DOCTOR', payload: action.payload });
                    break;

                // --- PATIENTS ---
                case 'ADD_PATIENT':
                    response = await authFetch(`${API_BASE}/patients`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(action.payload)
                    });
                    data = await response.json();
                    if (response.ok) dispatch({ type: 'ADD_PATIENT', payload: data });
                    return data;

                case 'UPDATE_PATIENT':
                    response = await authFetch(`${API_BASE}/patients/${action.payload.id}`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(action.payload)
                    });
                    data = await response.json();
                    if (response.ok) dispatch({ type: 'UPDATE_PATIENT', payload: data });
                    return data;

                case 'DELETE_PATIENT':
                    response = await authFetch(`${API_BASE}/patients/${action.payload}`, { method: 'DELETE' });
                    if (response.ok) dispatch({ type: 'DELETE_PATIENT', payload: action.payload });
                    break;

                // --- APPOINTMENTS ---
                case 'ADD_APPOINTMENT':
                    response = await authFetch(`${API_BASE}/appointments`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(action.payload)
                    });
                    data = await response.json();
                    if (response.ok) dispatch({ type: 'ADD_APPOINTMENT', payload: data });
                    return data;

                // SPECIAL CASE: Only status update is supported by API for appointments via PUT usually, 
                // but let's check if we need full update.
                // Server code: app.put('/api/appointments/:id/status'
                case 'UPDATE_APPOINTMENT_STATUS':
                    response = await authFetch(`${API_BASE}/appointments/${action.payload.id}/status`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ status: action.payload.status, reason: action.payload.reason })
                    });
                    data = await response.json();
                    if (response.ok) {
                        dispatch({ type: 'UPDATE_APPOINTMENT_STATUS', payload: data });
                        fetchNotifications();
                    }
                    return data;

                case 'RESCHEDULE_APPOINTMENT':
                    response = await authFetch(`${API_BASE}/appointments/${action.payload.id}/reschedule`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ newDate: action.payload.newDate, reason: action.payload.reason })
                    });
                    data = await response.json();
                    if (response.ok && !data.requiresFee) {
                        dispatch({ type: 'UPDATE_APPOINTMENT', payload: data });
                        fetchNotifications();
                    }
                    return { ok: response.ok, ...data };

                case 'ACKNOWLEDGE_APPOINTMENT':
                    response = await authFetch(`${API_BASE}/appointments/${action.payload.id}/acknowledge`, {
                        method: 'POST'
                    });
                    data = await response.json();
                    if (response.ok) {
                        dispatch({ type: 'UPDATE_APPOINTMENT', payload: data });
                        fetchNotifications();
                    }
                    return data;

                case 'PATIENT_CANCEL_APPOINTMENT':
                    response = await authFetch(`${API_BASE}/appointments/${action.payload.id}/patient-cancel`, {
                        method: 'POST'
                    });
                    data = await response.json();
                    if (response.ok) {
                        dispatch({ type: 'UPDATE_APPOINTMENT', payload: data });
                        fetchNotifications();
                    }
                    return data;

                case 'DELETE_APPOINTMENT':
                    response = await authFetch(`${API_BASE}/appointments/${action.payload}`, { method: 'DELETE' });
                    if (response.ok) dispatch({ type: 'DELETE_APPOINTMENT', payload: action.payload });
                    break;

                // --- SETTINGS ---
                case 'UPDATE_SETTINGS':
                    response = await authFetch(`${API_BASE}/settings`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(action.payload)
                    });
                    data = await response.json();
                    if (response.ok) dispatch({ type: 'UPDATE_SETTINGS', payload: data });
                    return data;

                default:
                    // Fallback for sync actions or unhandled ones
                    dispatch(action);
            }
        } catch (error) {
            console.error("API Action Failed:", action.type, error);
            // Surface the error to the caller instead of blocking the UI with alert()
            throw error;
        }
    }, [authFetch, fetchNotifications]);

    const [darkMode, setDarkMode] = useState(() => {
        try {
            return localStorage.getItem('theme') === 'dark';
        } catch {
            return false;
        }
    });

    const toggleTheme = useCallback(() => {
        setDarkMode(prev => {
            const newMode = !prev;
            try {
                localStorage.setItem('theme', newMode ? 'dark' : 'light');
                if (newMode) {
                    document.documentElement.classList.add('dark');
                } else {
                    document.documentElement.classList.remove('dark');
                }
            } catch (e) { console.error(e); }
            return newMode;
        });
    }, []);

    useEffect(() => {
        if (darkMode) {
            document.documentElement.classList.add('dark');
        }
    }, [darkMode]);

    const [currentUser, setCurrentUser] = useState(() => {
        try {
            return JSON.parse(localStorage.getItem('user')) || null;
        } catch { return null; }
    });

    const login = (role, userData = null, jwtToken = null) => {
        setUserRole(role);
        setCurrentUser(userData);
        localStorage.setItem('userRole', role);
        if (userData) localStorage.setItem('user', JSON.stringify(userData));
        if (jwtToken) {
            setToken(jwtToken);
            localStorage.setItem('token', jwtToken);
        }
    };

    const logout = () => {
        setUserRole(null);
        setCurrentUser(null);
        setToken(null);
        localStorage.removeItem('user');
        localStorage.removeItem('token');
        localStorage.removeItem('userRole');
    };

    const unreadCount = useMemo(() => notifications.filter(n => !n.is_read).length, [notifications]);

    const contextValue = useMemo(() => ({
        state,
        dispatch: asyncDispatch,
        loading,
        darkMode,
        toggleTheme,
        userRole,
        login,
        logout,
        currentUser,
        token,
        authFetch,
        API_BASE,
        refreshData: () => fetchData(),
        notifications,
        unreadCount,
        markNotificationRead,
        markAllNotificationsRead,
        refreshNotifications: fetchNotifications
    }), [state, asyncDispatch, loading, darkMode, toggleTheme, userRole, currentUser, token, authFetch, fetchData, notifications, unreadCount, markNotificationRead, markAllNotificationsRead, fetchNotifications]);

    return (
        <AppContext.Provider value={contextValue}>
            {!loading ? children : <div style={{ display: 'flex', height: '100vh', alignItems: 'center', justifyContent: 'center' }}>Loading...</div>}
        </AppContext.Provider>
    );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useApp = () => useContext(AppContext);
