import React, { useState, useEffect, useRef } from 'react';

const SlotHoldTimer = ({ expiresAt, onExpire }) => {
    const [timeLeft, setTimeLeft] = useState(() => {
        if (!expiresAt) return 0;
        const dist = new Date(expiresAt).getTime() - Date.now();
        return dist > 0 ? Math.floor(dist / 1000) : 0;
    });
    const onExpireRef = useRef(onExpire);

    useEffect(() => {
        onExpireRef.current = onExpire;
    }, [onExpire]);

    useEffect(() => {
        if (!expiresAt) return;
        const calculateTime = () => new Date(expiresAt).getTime() - Date.now();

        if (calculateTime() <= 0) {
            if (onExpireRef.current) onExpireRef.current();
            return;
        }

        const interval = setInterval(() => {
            const distance = calculateTime();
            if (distance <= 0) {
                clearInterval(interval);
                setTimeLeft(0);
                if (onExpireRef.current) onExpireRef.current();
            } else {
                setTimeLeft(Math.floor(distance / 1000));
            }
        }, 1000);

        return () => clearInterval(interval);
    }, [expiresAt]);

    const minutes = Math.floor(timeLeft / 60);
    const seconds = timeLeft % 60;
    const isWarning = timeLeft < 120;

    if (timeLeft <= 0) return null;

    return (
        <div style={{
            padding: '0.5rem 1rem',
            background: isWarning ? 'hsl(var(--danger) / 0.1)' : 'hsl(var(--accent) / 0.1)',
            color: isWarning ? 'hsl(var(--danger))' : 'hsl(var(--accent))',
            borderRadius: '8px',
            fontWeight: 600,
            display: 'inline-flex',
            alignItems: 'center',
            marginBottom: '1rem',
            fontSize: '0.875rem'
        }}>
            Slot held for {minutes}:{seconds < 10 ? `0${seconds}` : seconds}
        </div>
    );
};

export default SlotHoldTimer;
