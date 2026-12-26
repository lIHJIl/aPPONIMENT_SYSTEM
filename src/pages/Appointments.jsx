import React, { useState, useMemo } from 'react';
import { Plus, Trash2, CheckCircle, XCircle, Calendar, Clock, CalendarClock, AlertTriangle, Phone } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/UI/Toast';
import Modal from '../components/UI/Modal';
import { format, parseISO, addMinutes, parse, isWithinInterval } from 'date-fns';
import { useNavigate } from 'react-router-dom';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api';

const Appointments = () => {
    const { state, dispatch, userRole, currentUser, authFetch, refreshData, API_BASE: ctxApiBase } = useApp();
    const { addToast } = useToast();
    const apiBase = ctxApiBase || API_BASE;
    const navigate = useNavigate();
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [processing, setProcessing] = useState(false);
    const [rescheduleTarget, setRescheduleTarget] = useState(null);
    const [rescheduleData, setRescheduleData] = useState({ newDate: '', reason: '' });
    const [rescheduleProcessing, setRescheduleProcessing] = useState(false);
    const [cancelModalTarget, setCancelModalTarget] = useState(null);
    const [cancelReason, setCancelReason] = useState('');

    const [formData, setFormData] = useState({
        doctorId: '',
        patientId: '',
        date: '',
        reason: ''
    });

    // Auto-select patient for patient users
    React.useEffect(() => {
        if (userRole === 'patient' && currentUser) {
            setFormData(prev => ({ ...prev, patientId: currentUser.id }));
        }
    }, [userRole, currentUser, isModalOpen]);

    const getDoctorName = (id) => state.doctors.find(d => d.id === id)?.name || 'Unknown Doctor';
    const getPatient = (id) => state.patients.find(p => p.id === id);
    const getPatientName = (id) => getPatient(id)?.name || 'Unknown Patient';

    const renderTimeSlots = (doctorId, selectedDateStr, onSelectSlot, excludeAppointmentId = null) => {
        const slots = [];
        const { workingHoursStart, workingHoursEnd, breakStart, breakEnd, slotDuration = 30 } = state.clinicSettings;
        const dateStr = format(new Date(selectedDateStr), 'yyyy-MM-dd');

        let start = parse(workingHoursStart, 'HH:mm', new Date(selectedDateStr));
        const end = parse(workingHoursEnd, 'HH:mm', new Date(selectedDateStr));
        const bStart = breakStart ? parse(breakStart, 'HH:mm', new Date(selectedDateStr)) : null;
        const bEnd = breakEnd ? parse(breakEnd, 'HH:mm', new Date(selectedDateStr)) : null;

        while (start < end) {
            const timeStr = format(start, 'HH:mm');
            const slotTimeISO = `${dateStr}T${timeStr}`;
            const isBreak = bStart && bEnd && isWithinInterval(addMinutes(start, 1), { start: bStart, end: bEnd });
            const isBooked = state.appointments.some(apt => {
                if (apt.id === excludeAppointmentId) return false;
                if (apt.doctorId !== doctorId || apt.status === 'Cancelled') return false;
                const aptDate = new Date(apt.date);
                const slotDate = new Date(slotTimeISO);
                return Math.abs(slotDate - aptDate) < (slotDuration * 60 * 1000);
            });
            const isPast = new Date(slotTimeISO) < new Date();
            const isDisabled = isBreak || isBooked || isPast;
            const isSelected = selectedDateStr && format(new Date(selectedDateStr), 'HH:mm') === timeStr;

            slots.push(
                <button
                    key={timeStr}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => onSelectSlot(slotTimeISO)}
                    className={isDisabled ? '' : 'btn'}
                    style={{
                        padding: '0.5rem',
                        fontSize: '0.875rem',
                        borderRadius: '6px',
                        backgroundColor: isSelected ? 'hsl(var(--primary))' : isDisabled ? 'hsla(var(--text-muted), 0.1)' : 'hsl(var(--surface))',
                        color: isSelected ? 'white' : isDisabled ? 'hsl(var(--text-muted))' : 'hsl(var(--text-main))',
                        border: isSelected ? 'none' : '1px solid hsla(var(--text-muted), 0.2)',
                        cursor: isDisabled ? 'not-allowed' : 'pointer'
                    }}
                >
                    {timeStr}
                </button>
            );
            start = addMinutes(start, slotDuration);
        }
        return slots.length > 0 ? slots : <div style={{ gridColumn: 'span 4', textAlign: 'center', color: '#888' }}>No slots available. Check clinic settings.</div>;
    };

    // ... (checkAvailability and handleSubmit remain same, just ensuring correct context usage)
    const checkAvailability = (doctorId, date) => {
        // Simple 30 min slot check
        const newDate = new Date(date);
        return !state.appointments.some(apt => {
            if (apt.doctorId !== doctorId || apt.status === 'Cancelled') return false;
            const aptDate = new Date(apt.date);
            // Check if within slotDuration of an existing appointment
            const duration = state.clinicSettings.slotDuration || 30;
            const diff = Math.abs(newDate - aptDate) / (1000 * 60);
            return diff < duration;
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        const selectedDate = new Date(formData.date);
        const now = new Date();

        if (selectedDate < now) {
            addToast('Cannot book appointments in the past.', 'error');
            return;
        }

        const { breakStart, breakEnd } = state.clinicSettings;
        if (breakStart && breakEnd) {
            const appointmentTime = parse(format(selectedDate, 'HH:mm'), 'HH:mm', new Date());
            const bStart = parse(breakStart, 'HH:mm', new Date());
            const bEnd = parse(breakEnd, 'HH:mm', new Date());

            if (isWithinInterval(appointmentTime, { start: bStart, end: bEnd })) {
                addToast(`Cannot book during break hours (${breakStart} - ${breakEnd}).`, 'error');
                return;
            }
        }

        if (!checkAvailability(formData.doctorId, formData.date)) {
            const duration = state.clinicSettings.slotDuration || 30;
            addToast(`Doctor is not available at this time (${duration} min slot conflict).`, 'error');
            return;
        }
        setProcessing(true);
        try {
            const res = await dispatch({ type: 'ADD_APPOINTMENT', payload: formData });
            if (res?.error) throw new Error(res.error);
            setIsModalOpen(false);
            setFormData({ doctorId: '', patientId: userRole === 'patient' && currentUser ? currentUser.id : '', date: '', reason: '' });
            if (res && res.id) {
                navigate(`/payment/${res.id}`);
            }
        } catch (err) {
            addToast('Failed to book appointment: ' + err.message, 'error');
        } finally {
            setProcessing(false);
        }
    };

    const handleStatusChange = async (id, status, reason = undefined) => {
        if (status === 'Cancelled' && ['admin', 'staff'].includes(userRole) && reason === undefined) {
            setCancelModalTarget(id);
            setCancelReason('');
            return;
        }
        try {
            const res = await dispatch({ type: 'UPDATE_APPOINTMENT_STATUS', payload: { id, status, reason } });
            if (res?.error) throw new Error(res.error);
            addToast(`Appointment marked as ${status}.`, 'success');
        } catch (err) {
            addToast(err.message || 'Failed to update status.', 'error');
        }
    };

    const handleConfirmAdminCancel = async (e) => {
        e.preventDefault();
        if (!cancelModalTarget) return;
        const targetId = cancelModalTarget;
        setCancelModalTarget(null);
        await handleStatusChange(targetId, 'Cancelled', cancelReason.trim() || 'Cancelled by clinic staff');
    };

    const openRescheduleModal = (apt) => {
        setRescheduleTarget(apt);
        setRescheduleData({ newDate: '', reason: '' });
    };

    const handleRescheduleSubmit = async (e) => {
        e.preventDefault();
        if (!rescheduleTarget || !rescheduleData.newDate) return;
        setRescheduleProcessing(true);
        try {
            const res = await dispatch({
                type: 'RESCHEDULE_APPOINTMENT',
                payload: { id: rescheduleTarget.id, newDate: rescheduleData.newDate, reason: rescheduleData.reason }
            });
            if (!res.ok) {
                addToast(res.error || 'Failed to reschedule appointment', 'error');
                return;
            }
            if (res.requiresFee) {
                const targetId = rescheduleTarget.id;
                setRescheduleTarget(null);
                navigate(`/payment/${targetId}?mode=reschedule&feeAmount=${res.feeAmount}&newDate=${encodeURIComponent(res.newDate)}`, {
                    state: { feeAmount: res.feeAmount, newDate: res.newDate, expiresAt: res.expiresAt }
                });
                return;
            }
            setRescheduleTarget(null);
            addToast('Appointment rescheduled successfully.', 'success');
        } catch (err) {
            addToast('Reschedule failed: ' + err.message, 'error');
        } finally {
            setRescheduleProcessing(false);
        }
    };

    const handleAcknowledge = async (id) => {
        try {
            await dispatch({ type: 'ACKNOWLEDGE_APPOINTMENT', payload: { id } });
            addToast('Change acknowledged.', 'success');
        } catch (err) {
            addToast(err.message || 'Failed to acknowledge.', 'error');
        }
    };

    const handlePatientCancel = async (id) => {
        try {
            await dispatch({ type: 'PATIENT_CANCEL_APPOINTMENT', payload: { id } });
            addToast('Appointment cancelled.', 'info');
        } catch (err) {
            addToast(err.message || 'Failed to cancel appointment.', 'error');
        }
    };

    const handleDelete = async (id) => {
        try {
            await dispatch({ type: 'DELETE_APPOINTMENT', payload: id });
            addToast('Appointment deleted.', 'info');
        } catch (err) {
            addToast(err.message || 'Failed to delete appointment.', 'error');
        }
    };

    const handleRefund = async (id) => {
        try {
            const payRes = await authFetch(`${apiBase}/appointments/${id}/payment`);
            const payData = await payRes.json();
            if (!payData.payments || payData.payments.length === 0) {
                addToast('No payments found.', 'warning');
                return;
            }
            const validPayment = payData.payments.find(p => p.status === 'succeeded');
            if (!validPayment) {
                addToast('No valid successful payment to refund.', 'warning');
                return;
            }

            const res = await authFetch(`${apiBase}/admin/payments/${validPayment.id}/refund`, {
                method: 'POST'
            });
            if (res.ok) {
                addToast('Refund processed successfully.', 'success');
                await refreshData();
            } else {
                const errData = await res.json();
                addToast('Refund failed: ' + errData.error, 'error');
            }
        } catch (e) {
            addToast('Error processing refund: ' + e.message, 'error');
        }
    };

    // Sort: Pending first, then by date
    const sortedAppointments = useMemo(() => {
        const filtered = userRole === 'patient' && currentUser
            ? state.appointments.filter(apt => apt.patientId === currentUser.id)
            : state.appointments;
        return [...filtered].sort((a, b) => {
            if (a.status === 'Pending' && b.status !== 'Pending') return -1;
            if (a.status !== 'Pending' && b.status === 'Pending') return 1;
            return new Date(b.date) - new Date(a.date);
        });
    }, [state.appointments, userRole, currentUser]);

    const pendingPatientChanges = userRole === 'patient'
        ? sortedAppointments.filter(apt => apt.change_status === 'pending_patient_response')
        : [];

    const isWithin24h = (dateStr) => (new Date(dateStr).getTime() - Date.now()) <= 24 * 60 * 60 * 1000;

    return (
        <div>
            <div className="page-header">
                <div>
                    <h1 style={{ fontSize: '2rem', fontWeight: 700, marginBottom: '0.5rem' }}>Appointments</h1>
                    <p style={{ color: 'hsl(var(--text-muted))' }}>Schedule and manage visits</p>
                </div>
                <button className="btn btn-primary" onClick={() => setIsModalOpen(true)}>
                    <Plus size={20} />
                    New Appointment
                </button>
            </div>

            {pendingPatientChanges.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.25rem' }}>
                    {pendingPatientChanges.map(apt => (
                        <div
                            key={apt.id}
                            className="card"
                            style={{
                                borderLeft: `6px solid ${apt.is_urgent ? 'hsl(var(--danger))' : 'hsl(var(--warning))'}`,
                                background: apt.is_urgent ? 'hsla(var(--danger), 0.08)' : 'hsla(var(--warning), 0.08)'
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                                <div>
                                    <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem', color: apt.is_urgent ? 'hsl(var(--danger))' : 'hsl(var(--warning))' }}>
                                        <AlertTriangle size={18} />
                                        {apt.is_urgent ? 'URGENT: Appointment Changed Before Travel' : 'Clinic Updated Your Appointment'}
                                    </div>
                                    <p style={{ margin: '0.3rem 0 0', fontSize: '0.9rem' }}>
                                        Dr. {getDoctorName(apt.doctorId)} —{' '}
                                        {apt.status === 'Cancelled'
                                            ? `Cancelled (${format(parseISO(apt.date), 'MMM d, h:mm a')}).`
                                            : `Moved from ${apt.previous_date ? format(parseISO(apt.previous_date), 'MMM d, h:mm a') : 'previous slot'} to ${format(parseISO(apt.date), 'MMM d, h:mm a')}.`}
                                        {apt.change_reason ? ` Reason: ${apt.change_reason}` : ''}
                                    </p>
                                </div>
                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                    <button className="btn btn-primary" onClick={() => handleAcknowledge(apt.id)} style={{ padding: '0.4rem 0.85rem', fontSize: '0.85rem' }}>
                                        {apt.status === 'Cancelled' ? 'Acknowledge' : 'Accept New Time'}
                                    </button>
                                    {apt.status !== 'Cancelled' && (
                                        <button
                                            className="btn btn-outline"
                                            onClick={() => handlePatientCancel(apt.id)}
                                            style={{ padding: '0.4rem 0.85rem', fontSize: '0.85rem', borderColor: 'hsl(var(--danger))', color: 'hsl(var(--danger))' }}
                                        >
                                            Cancel{apt.amount_paid > 0 ? ' & Request Refund' : ''}
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <div className="table-container" style={{ background: 'hsl(var(--surface))', borderRadius: '12px', boxShadow: 'var(--shadow-sm)' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                        <tr>
                            <th style={{ padding: '1rem', fontWeight: 600 }}>Date & Time</th>
                            <th style={{ padding: '1rem', fontWeight: 600 }}>Patient</th>
                            <th style={{ padding: '1rem', fontWeight: 600 }}>Doctor</th>
                            <th style={{ padding: '1rem', fontWeight: 600 }}>Status</th>
                            <th style={{ padding: '1rem', fontWeight: 600 }}>Payment</th>
                            <th style={{ padding: '1rem', fontWeight: 600 }}>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {sortedAppointments.map(apt => (
                            <tr key={apt.id}>
                                <td style={{ padding: '1rem' }}>
                                    <div style={{ fontWeight: 500 }}>{format(parseISO(apt.date), 'MMM d, yyyy')}</div>
                                    <div style={{ fontSize: '0.875rem', color: 'hsl(var(--text-muted))', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                                        <Clock size={14} /> {format(parseISO(apt.date), 'p')}
                                    </div>
                                    {apt.previous_date && (
                                        <div style={{ fontSize: '0.75rem', color: 'hsl(var(--text-muted))', textDecoration: 'line-through' }}>
                                            Was: {format(parseISO(apt.previous_date), 'MMM d, p')}
                                        </div>
                                    )}
                                </td>
                                <td style={{ padding: '1rem' }}>
                                    <div>{getPatientName(apt.patientId)}</div>
                                    {['admin', 'staff'].includes(userRole) && apt.change_status === 'pending_patient_response' && getPatient(apt.patientId)?.phone && (
                                        <div style={{ fontSize: '0.75rem', color: 'hsl(var(--danger))', display: 'flex', alignItems: 'center', gap: '0.25rem', marginTop: '0.2rem' }}>
                                            <Phone size={12} /> {getPatient(apt.patientId).phone}
                                        </div>
                                    )}
                                </td>
                                <td style={{ padding: '1rem' }}>{getDoctorName(apt.doctorId)}</td>
                                <td style={{ padding: '1rem' }}>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', alignItems: 'flex-start' }}>
                                        <span style={{
                                            padding: '0.25rem 0.75rem',
                                            borderRadius: '20px',
                                            fontSize: '0.875rem',
                                            fontWeight: 500,
                                            backgroundColor: apt.status === 'Pending' ? '#fef3c7' : apt.status === 'Completed' ? '#dcfce7' : '#fee2e2',
                                            color: apt.status === 'Pending' ? '#d97706' : apt.status === 'Completed' ? '#16a34a' : '#dc2626'
                                        }}>
                                            {apt.status}
                                        </span>
                                        {apt.change_status === 'pending_patient_response' && (
                                            <span style={{
                                                padding: '0.15rem 0.5rem',
                                                borderRadius: '12px',
                                                fontSize: '0.72rem',
                                                fontWeight: 600,
                                                backgroundColor: apt.is_urgent ? '#fee2e2' : '#fef3c7',
                                                color: apt.is_urgent ? '#dc2626' : '#b45309'
                                            }}>
                                                {apt.is_urgent ? 'URGENT: Unacknowledged' : 'Unacknowledged'}
                                            </span>
                                        )}
                                        {apt.refund_status === 'requested' && (
                                            <span style={{
                                                padding: '0.15rem 0.5rem',
                                                borderRadius: '12px',
                                                fontSize: '0.72rem',
                                                fontWeight: 600,
                                                backgroundColor: '#ede9fe',
                                                color: '#6d28d9'
                                            }}>
                                                Refund Requested
                                            </span>
                                        )}
                                    </div>
                                </td>
                                <td style={{ padding: '1rem' }}>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', alignItems: 'flex-start' }}>
                                        <span style={{
                                            padding: '0.25rem 0.75rem',
                                            borderRadius: '20px',
                                            fontSize: '0.875rem',
                                            fontWeight: 500,
                                            backgroundColor: apt.payment_status === 'paid' ? '#dcfce7' : apt.payment_status === 'partial' ? '#fef3c7' : '#fee2e2',
                                            color: apt.payment_status === 'paid' ? '#16a34a' : apt.payment_status === 'partial' ? '#d97706' : '#dc2626'
                                        }}>
                                            {apt.payment_status === 'paid' ? 'Paid in Full' : apt.payment_status === 'partial' ? 'Partially Paid' : 'Payment Due'}
                                        </span>
                                        {apt.payment_status === 'partial' && userRole === 'patient' && (
                                            <button 
                                                onClick={() => navigate(`/pay-remainder/${apt.id}`)} 
                                                style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem', background: 'transparent', border: '1px solid currentColor', borderRadius: '4px', cursor: 'pointer', color: 'hsl(var(--primary))' }}
                                            >
                                                Pay Remainder
                                            </button>
                                        )}
                                    </div>
                                </td>
                                <td style={{ padding: '1rem' }}>
                                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                        {['admin', 'staff'].includes(userRole) && (
                                            <>
                                                {apt.status === 'Pending' && (
                                                    <>
                                                        <button title="Reschedule" onClick={() => openRescheduleModal(apt)} className="btn" style={{ padding: '0.25rem', color: 'hsl(var(--primary))' }}>
                                                            <CalendarClock size={18} />
                                                        </button>
                                                        <button title="Complete" onClick={() => handleStatusChange(apt.id, 'Completed')} className="btn" style={{ padding: '0.25rem', color: 'hsl(var(--success))' }}>
                                                            <CheckCircle size={18} />
                                                        </button>
                                                        <button title="Cancel" onClick={() => handleStatusChange(apt.id, 'Cancelled')} className="btn" style={{ padding: '0.25rem', color: 'hsl(var(--danger))' }}>
                                                            <XCircle size={18} />
                                                        </button>
                                                    </>
                                                )}
                                                <button title="Delete" onClick={() => handleDelete(apt.id)} className="btn" style={{ padding: '0.25rem', color: '#9ca3af' }}>
                                                    <Trash2 size={18} />
                                                </button>
                                                {userRole === 'admin' && (apt.payment_status === 'paid' || apt.payment_status === 'partial') && (
                                                    <button title="Refund" onClick={() => handleRefund(apt.id)} className="btn" style={{ padding: '0.25rem 0.5rem', color: 'hsl(var(--primary))', border: '1px solid currentColor', fontSize: '0.75rem', borderRadius: '4px' }}>
                                                        Refund
                                                    </button>
                                                )}
                                            </>
                                        )}
                                        {userRole === 'patient' && apt.status === 'Pending' && apt.booking_status === 'confirmed' && (
                                            <button
                                                type="button"
                                                onClick={() => openRescheduleModal(apt)}
                                                className="btn"
                                                style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem', border: '1px solid hsl(var(--primary))', color: 'hsl(var(--primary))', borderRadius: '6px' }}
                                            >
                                                <CalendarClock size={14} /> Reschedule
                                            </button>
                                        )}
                                    </div>
                                </td>
                            </tr>
                        ))}
                        {sortedAppointments.length === 0 && (
                            <tr>
                                <td colSpan="6" style={{ padding: '3rem', textAlign: 'center', color: 'hsl(var(--text-muted))' }}>
                                    No appointments found.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            <Modal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                title="Book Appointment"
            >
                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Patient</label>
                        <select
                            required
                            disabled={userRole === 'patient'}
                            value={formData.patientId}
                            onChange={(e) => setFormData({ ...formData, patientId: e.target.value })}
                            style={{ width: '100%', padding: '0.75rem', borderRadius: '8px', background: userRole === 'patient' ? '#f3f4f6' : 'white' }}
                        >
                            <option value="">Select Patient</option>
                            {state.patients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                    </div>
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Doctor</label>
                        <select
                            required
                            value={formData.doctorId}
                            onChange={(e) => setFormData({ ...formData, doctorId: e.target.value })}
                            style={{ width: '100%', padding: '0.75rem', borderRadius: '8px' }}
                        >
                            <option value="">Select Doctor</option>
                            {state.doctors.map(d => <option key={d.id} value={d.id}>{d.name} ({d.specialty})</option>)}
                        </select>
                    </div>
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Date</label>
                        <input
                            required
                            type="date"
                            min={new Date().toISOString().slice(0, 10)}
                            value={formData.date ? format(new Date(formData.date), 'yyyy-MM-dd') : ''}
                            onChange={(e) => setFormData({ ...formData, date: e.target.value ? new Date(`${e.target.value}T00:00`).toISOString() : '' })}
                            style={{ width: '100%', padding: '0.75rem', borderRadius: '8px', border: '1px solid #ddd', marginBottom: '1rem' }}
                        />
                    </div>

                    {formData.date && formData.doctorId && (
                        <div style={{ marginBottom: '1rem' }}>
                            <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Select Time Slot ({state.clinicSettings.slotDuration || 30} mins)</label>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.5rem', maxHeight: '200px', overflowY: 'auto', padding: '0.5rem', border: '1px solid #eee', borderRadius: '8px' }}>
                                {renderTimeSlots(formData.doctorId, formData.date, (slotISO) => setFormData({ ...formData, date: slotISO }))}
                            </div>
                        </div>
                    )}

                    <div className="form-row" style={{ marginTop: '1rem' }}>
                        <button type="button" onClick={() => setIsModalOpen(false)} className="btn" style={{ flex: 1, border: '1px solid #ddd' }}>Cancel</button>
                        <button type="submit" disabled={processing} className="btn btn-primary" style={{ flex: 1 }}>{processing ? 'Reserving slot...' : 'Confirm Appointment'}</button>
                    </div>
                </form>
            </Modal>

            <Modal
                isOpen={Boolean(rescheduleTarget)}
                onClose={() => setRescheduleTarget(null)}
                title="Reschedule Appointment"
            >
                {rescheduleTarget && (
                    <form onSubmit={handleRescheduleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        <div style={{ fontSize: '0.9rem', color: 'hsl(var(--text-muted))' }}>
                            Current slot: <strong>{format(parseISO(rescheduleTarget.date), 'MMM d, yyyy p')}</strong> with Dr. {getDoctorName(rescheduleTarget.doctorId)}
                        </div>

                        {userRole === 'patient' && (
                            <div style={{
                                padding: '0.75rem',
                                borderRadius: '8px',
                                fontSize: '0.85rem',
                                background: isWithin24h(rescheduleTarget.date) ? 'hsla(var(--warning), 0.12)' : 'hsla(var(--success), 0.12)',
                                color: isWithin24h(rescheduleTarget.date) ? 'hsl(var(--warning))' : 'hsl(var(--success))',
                                fontWeight: 500
                            }}>
                                {isWithin24h(rescheduleTarget.date)
                                    ? `This appointment is within 24 hours. A ${state.clinicSettings.reschedulingFeePercent ?? 10}% rescheduling fee applies via Stripe.`
                                    : 'More than 24 hours away — rescheduling is free.'}
                            </div>
                        )}

                        <div>
                            <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>New Date</label>
                            <input
                                required
                                type="date"
                                min={new Date().toISOString().slice(0, 10)}
                                value={rescheduleData.newDate ? format(new Date(rescheduleData.newDate), 'yyyy-MM-dd') : ''}
                                onChange={(e) => setRescheduleData({ ...rescheduleData, newDate: e.target.value ? new Date(`${e.target.value}T00:00`).toISOString() : '' })}
                                style={{ width: '100%', padding: '0.75rem', borderRadius: '8px', border: '1px solid #ddd' }}
                            />
                        </div>

                        {rescheduleData.newDate && (
                            <div>
                                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Select New Time Slot</label>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.5rem', maxHeight: '200px', overflowY: 'auto', padding: '0.5rem', border: '1px solid #eee', borderRadius: '8px' }}>
                                    {renderTimeSlots(rescheduleTarget.doctorId, rescheduleData.newDate, (slotISO) => setRescheduleData({ ...rescheduleData, newDate: slotISO }), rescheduleTarget.id)}
                                </div>
                            </div>
                        )}

                        {['admin', 'staff'].includes(userRole) && (
                            <div>
                                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Reason for Change (sent to patient)</label>
                                <input
                                    type="text"
                                    placeholder="e.g., Doctor emergency, clinic schedule update"
                                    value={rescheduleData.reason}
                                    onChange={(e) => setRescheduleData({ ...rescheduleData, reason: e.target.value })}
                                    style={{ width: '100%', padding: '0.75rem', borderRadius: '8px', border: '1px solid #ddd' }}
                                />
                            </div>
                        )}

                        <div className="form-row" style={{ marginTop: '0.5rem' }}>
                            <button type="button" onClick={() => setRescheduleTarget(null)} className="btn" style={{ flex: 1, border: '1px solid hsl(var(--border))' }}>Close</button>
                            <button type="submit" disabled={rescheduleProcessing || !rescheduleData.newDate || rescheduleData.newDate.endsWith('T00:00:00.000Z')} className="btn btn-primary" style={{ flex: 1 }}>
                                {rescheduleProcessing ? 'Processing...' : 'Confirm Reschedule'}
                            </button>
                        </div>
                    </form>
                )}
            </Modal>

            <Modal
                isOpen={Boolean(cancelModalTarget)}
                onClose={() => setCancelModalTarget(null)}
                title="Cancel Appointment"
            >
                <form onSubmit={handleConfirmAdminCancel} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <p style={{ margin: 0, fontSize: '0.9rem', color: 'hsl(var(--text-muted))' }}>
                        The patient will be notified immediately via email and in-app alert.
                    </p>
                    <div>
                        <label htmlFor="admin-cancel-reason" style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Reason (optional)</label>
                        <input
                            id="admin-cancel-reason"
                            type="text"
                            placeholder="e.g., Doctor unavailable"
                            value={cancelReason}
                            onChange={(e) => setCancelReason(e.target.value)}
                            style={{ width: '100%', padding: '0.75rem', borderRadius: '8px', border: '1px solid hsl(var(--border))', background: 'hsl(var(--surface))', color: 'hsl(var(--text-main))' }}
                        />
                    </div>
                    <div className="form-row">
                        <button type="button" onClick={() => setCancelModalTarget(null)} className="btn" style={{ flex: 1, border: '1px solid hsl(var(--border))' }}>Keep Appointment</button>
                        <button type="submit" className="btn" style={{ flex: 1, background: 'hsl(var(--danger))', color: 'white' }}>Confirm Cancel</button>
                    </div>
                </form>
            </Modal>
        </div >
    );
};

export default Appointments;
