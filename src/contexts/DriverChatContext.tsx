import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from './AuthContext';
import useFleetbase from '../hooks/use-fleetbase';
import { normalizeRooms, unreadTotal } from '../utils/driver-chat';

// ShipCode chat (request 8): the driver's rooms with the office and recipients. The list is polled every 20 s
// while the app is open (no socket yet); an open room polls its own messages (see DriverChatRoomScreen).
const DriverChatContext = createContext(null);
const LIST_POLL_MS = 20000;

export const DriverChatProvider = ({ children }) => {
    const { driver } = useAuth();
    const { adapter } = useFleetbase();
    const adapterRef = useRef(adapter);
    adapterRef.current = adapter;
    const [rooms, setRooms] = useState([]);
    // idle → loading → ok | error | unavailable (the server has no chat yet)
    const [status, setStatus] = useState('idle');
    const [error, setError] = useState(null);
    const loadingRef = useRef(false);

    const loadRooms = useCallback(async ({ quiet = false } = {}) => {
        const api = adapterRef.current;
        if (!api || loadingRef.current) return null;
        loadingRef.current = true;
        if (!quiet) setStatus((current) => (current === 'ok' ? current : 'loading'));
        try {
            const list = normalizeRooms(await api.get('chats'));
            setRooms(list);
            setStatus('ok');
            setError(null);
            return list;
        } catch (err) {
            if (err?.name === 'FeatureNotAvailableError') {
                setStatus('unavailable');
            } else if (!quiet) {
                console.warn('Error loading chats:', err);
                setError(err?.message ?? null);
                setStatus((current) => (current === 'ok' ? current : 'error'));
            }
            return null;
        } finally {
            loadingRef.current = false;
        }
    }, []);

    // poll while signed in and the app is in front
    useEffect(() => {
        if (!driver?.id || !adapter) {
            setRooms([]);
            setStatus('idle');
            return;
        }
        loadRooms();
        let timer = setInterval(() => loadRooms({ quiet: true }), LIST_POLL_MS);
        const subscription = AppState.addEventListener('change', (state) => {
            clearInterval(timer);
            if (state === 'active') {
                loadRooms({ quiet: true });
                timer = setInterval(() => loadRooms({ quiet: true }), LIST_POLL_MS);
            }
        });
        return () => {
            clearInterval(timer);
            subscription?.remove?.();
        };
    }, [driver?.id, !!adapter, loadRooms]);

    const updateRoom = useCallback((id, changes) => {
        setRooms((current) => current.map((room) => (room.id === id ? { ...room, ...changes } : room)));
    }, []);

    const api = useMemo(
        () => ({
            getMessages: (id, params = {}) => adapterRef.current.get(`chats/${id}/messages`, params),
            sendMessage: (id, body) => adapterRef.current.post(`chats/${id}/messages`, body, body?.type === 'photo' ? { timeoutMs: 120000 } : {}),
            startLive: (id, until) => adapterRef.current.post(`chats/${id}/live-location`, { until }),
            stopLive: (id) => adapterRef.current.delete(`chats/${id}/live-location`),
            markRead: (id, lastId) => adapterRef.current.post(`chats/${id}/read`, { last_id: lastId }),
        }),
        []
    );

    const value = useMemo(() => ({ rooms, status, error, unread: unreadTotal(rooms), loadRooms, updateRoom, ...api }), [rooms, status, error, loadRooms, updateRoom, api]);

    return <DriverChatContext.Provider value={value}>{children}</DriverChatContext.Provider>;
};

export const useDriverChat = () => {
    const context = useContext(DriverChatContext);
    if (!context) throw new Error('useDriverChat must be used within a DriverChatProvider');
    return context;
};

export default DriverChatContext;
