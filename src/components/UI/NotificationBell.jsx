import { useState } from 'react';
import { Bell, AlertTriangle, CheckCheck, ExternalLink } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import Modal from './Modal';

const NotificationBell = ({ onNavigate }) => {
    const { notifications, unreadCount, markNotificationRead, markAllNotificationsRead } = useApp();
    const [open, setOpen] = useState(false);
    const navigate = useNavigate();

    const handleOpenAppointments = (notif) => {
        if (!notif.is_read) markNotificationRead(notif.id);
        setOpen(false);
        if (onNavigate) onNavigate();
        navigate('/appointments');
    };

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    padding: '0.75rem 1rem',
                    borderRadius: '8px',
                    border: '1px solid var(--glass-border)',
                    background: unreadCount > 0 ? 'hsla(var(--warning), 0.12)' : 'transparent',
                    color: unreadCount > 0 ? 'hsl(var(--warning))' : 'hsl(var(--text-muted))',
                    cursor: 'pointer',
                    fontWeight: 500,
                    width: '100%'
                }}
            >
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <Bell size={20} />
                    Notifications
                </span>
                {unreadCount > 0 && (
                    <span style={{
                        background: 'hsl(var(--danger))',
                        color: 'white',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '999px'
                    }}>
                        {unreadCount}
                    </span>
                )}
            </button>

            <Modal isOpen={open} onClose={() => setOpen(false)} title="Notifications">
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {unreadCount > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <button
                                type="button"
                                className="btn"
                                onClick={markAllNotificationsRead}
                                style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem', border: '1px solid var(--glass-border)' }}
                            >
                                <CheckCheck size={15} /> Mark all read
                            </button>
                        </div>
                    )}

                    {notifications.length === 0 ? (
                        <p style={{ color: 'hsl(var(--text-muted))', textAlign: 'center', padding: '1.5rem 0' }}>
                            No notifications yet.
                        </p>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', maxHeight: '60vh', overflowY: 'auto' }}>
                            {notifications.map(n => (
                                <div
                                    key={n.id}
                                    style={{
                                        padding: '0.85rem',
                                        borderRadius: '8px',
                                        border: n.is_urgent ? '1px solid hsl(var(--danger))' : '1px solid var(--glass-border)',
                                        background: n.is_read ? 'transparent' : (n.is_urgent ? 'hsla(var(--danger), 0.08)' : 'hsla(var(--primary), 0.06)'),
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: '0.35rem'
                                    }}
                                >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                                        <span style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem', color: n.is_urgent ? 'hsl(var(--danger))' : 'inherit' }}>
                                            {Boolean(n.is_urgent) && <AlertTriangle size={16} />}
                                            {n.title}
                                        </span>
                                        {!n.is_read && (
                                            <span style={{ fontSize: '0.7rem', background: 'hsl(var(--primary))', color: 'white', padding: '1px 6px', borderRadius: '4px' }}>NEW</span>
                                        )}
                                    </div>
                                    <p style={{ margin: 0, fontSize: '0.875rem', color: 'hsl(var(--text-muted))' }}>{n.message}</p>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.25rem' }}>
                                        <span style={{ fontSize: '0.75rem', color: 'hsl(var(--text-muted))' }}>
                                            {n.created_at ? new Date(n.created_at).toLocaleString() : ''}
                                        </span>
                                        <button
                                            type="button"
                                            className="btn btn-primary"
                                            onClick={() => handleOpenAppointments(n)}
                                            style={{ fontSize: '0.75rem', padding: '0.25rem 0.65rem' }}
                                        >
                                            View <ExternalLink size={12} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </Modal>
        </>
    );
};

export default NotificationBell;
