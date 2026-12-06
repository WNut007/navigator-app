import React, { useState, useRef, useMemo, useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { Text, YStack, XStack, useTheme } from 'tamagui';
import { FontAwesomeIcon } from '@fortawesome/react-native-fontawesome';
import { faBuilding, faTruck } from '@fortawesome/free-solid-svg-icons';
import { Driver, Place } from '@fleetbase/sdk';
import { useLocation } from '../contexts/LocationContext';
import { restoreFleetbasePlace, getCoordinates, getDefaultCoordinates } from '../utils/location';
import MapErrorBoundary from './MapErrorBoundary';
import { config, last, first } from '../utils';
import { formattedAddressFromPlace } from '../utils/location';
import { toast } from '../utils/toast';
import MapView, { Marker, Polyline } from 'react-native-maps';
import Svg, { Path, Text as SvgText } from 'react-native-svg';
import MapViewDirections from 'react-native-maps-directions';
import LocationMarker from './LocationMarker';
import DriverMarker from './DriverMarker';
import useFleetbase from '../hooks/use-fleetbase';

// Utility functions
const calculateDeltas = (zoom) => {
    const baseDelta = 0.005;
    return baseDelta * zoom;
};

const calculateZoomLevel = (latitudeDelta) => Math.log2(360 / latitudeDelta);

const calculateOffset = (zoomLevel) => {
    const baseOffsetX = 50;
    const baseOffsetY = -700;
    const zoomFactor = 1 / zoomLevel;
    return {
        x: baseOffsetX * zoomFactor,
        y: baseOffsetY * zoomFactor,
    };
};

// A coordinate is usable only if both parts are finite numbers and it isn't the 0,0 "no location" placeholder
const isValidCoordinate = (coordinate) => {
    if (!coordinate) return false;
    const latitude = Number(coordinate.latitude);
    const longitude = Number(coordinate.longitude);
    return Number.isFinite(latitude) && Number.isFinite(longitude) && !(latitude === 0 && longitude === 0);
};

// Returns null instead of throwing when a place has no (valid) location
const getPlaceCoords = (place) => {
    try {
        const [latitude, longitude] = getCoordinates(place);
        const coordinate = { latitude: Number(latitude), longitude: Number(longitude) };
        return isValidCoordinate(coordinate) ? coordinate : null;
    } catch (error) {
        return null;
    }
};

// Reusable marker label component
const MarkerLabel = ({ label, markerOffset, theme, icon }) => (
    <YStack mb={8} px='$2' py='$2' bg='$gray-900' borderRadius='$4' space='$1' shadowColor='$shadowColor' shadowOffset={markerOffset} shadowOpacity={0.25} shadowRadius={3} width={180}>
        <XStack space='$2'>
            <YStack justifyContent='center'>
                <FontAwesomeIcon icon={icon ?? faBuilding} color={theme['$gray-200'].val} size={14} />
            </YStack>
            <YStack flex={1} space='$1'>
                <Text fontSize='$2' color='$gray-200' numberOfLines={1}>
                    {label}
                </Text>
            </YStack>
        </XStack>
    </YStack>
);

// ShipCode pins (mockup 4P): drop-shaped, tip on the stop. Green ✓ = done, orange (bigger) = heading there
// now, white with navy edge = later; the pickup shows a box instead of a number.
const PIN_PATH = 'M20 51C20 51 3 31 3 19a17 17 0 0134 0c0 12-17 32-17 32z';
const StopPin = ({ stop }) => {
    const done = stop.state === 'done';
    const now = stop.state === 'now';
    const width = now ? 44 : 34;
    const fill = done ? '#15803D' : now ? '#F26B1D' : stop.kind === 'pickup' ? '#0B1F3A' : '#FFFFFF';
    const edge = done || now || stop.kind === 'pickup' ? '#FFFFFF' : '#0B1F3A';
    const ink = fill === '#FFFFFF' ? '#0B1F3A' : '#FFFFFF';
    return (
        <Svg width={width} height={width * 1.3} viewBox='0 0 40 52'>
            <Path d={PIN_PATH} fill={fill} stroke={edge} strokeWidth={2.5} />
            {done ? (
                <Path d='M12 19l6 6 10-11' fill='none' stroke='#FFFFFF' strokeWidth={3.5} strokeLinecap='round' strokeLinejoin='round' />
            ) : stop.kind === 'pickup' ? (
                <Path d='M12 14l8-4 8 4v10l-8 4-8-4z M12 14l8 4 8-4 M20 18v10' fill='none' stroke={ink} strokeWidth={2.2} strokeLinejoin='round' />
            ) : (
                <SvgText x={20} y={25} textAnchor='middle' fontSize={17} fontWeight='700' fill={ink}>
                    {stop.label}
                </SvgText>
            )}
        </Svg>
    );
};

const LiveOrderRouteMap = ({
    children,
    order,
    zoom = 1,
    width = '100%',
    height = '100%',
    mapViewProps,
    markerSize = 'sm',
    edgePaddingTop = 50,
    edgePaddingBottom = 50,
    edgePaddingLeft = 50,
    edgePaddingRight = 50,
    scrollEnabled = true,
    focusCurrentDestination = false,
    // ShipCode: numbered stops for multi-drop jobs: [{ key, coordinate, label, kind: 'pickup'|'drop', state: 'done'|'now'|'next' }]
    stops = null,
    // ShipCode: road route through the stops from the server ([{ latitude, longitude }]); straight lines without it
    routeCoordinates = null,
    ...props
}) => {
    const theme = useTheme();
    const mapRef = useRef(null);
    const { getDriverLocationAsPlace } = useLocation();
    const { adapter } = useFleetbase();

    // Retrieve attributes from the order
    const pickup = order.getAttribute('payload.pickup');
    const dropoff = order.getAttribute('payload.dropoff');
    const waypoints = order.getAttribute('payload.waypoints', []) ?? [];

    const currentDestination = useMemo(() => {
        const currentWaypoint = order.getAttribute('payload.current_waypoint');
        const locations = [pickup, ...waypoints, dropoff].filter(Boolean);
        const destination = locations.find((place) => place?.id === currentWaypoint) ?? locations[0];

        return new Place(destination);
    }, [pickup, dropoff, waypoints, order]);

    // Determine the start waypoint
    const startWaypoint = !pickup && waypoints.length > 0 ? waypoints[0] : pickup;
    let start = focusCurrentDestination ? getDriverLocationAsPlace() : restoreFleetbasePlace(startWaypoint, adapter);

    // Determine the end waypoint.
    const endWaypoint = !dropoff && waypoints.length > 0 && last(waypoints) !== first(waypoints) ? last(waypoints) : dropoff;
    let end = focusCurrentDestination ? currentDestination : restoreFleetbasePlace(endWaypoint, adapter);

    // Get the coordinates for start and end places
    const origin = getPlaceCoords(start);
    const destination = getPlaceCoords(end);

    // Get only the "middle" waypoints (excluding the first and last ones)
    const middleWaypoints = focusCurrentDestination ? [] : waypoints
              .slice(1, -1)
              .map((waypoint) => ({ ...waypoint, coordinate: getPlaceCoords(waypoint) }))
              .filter((waypoint) => waypoint.coordinate);

    // Adjust marker size if a bunch of middle waypoints
    markerSize = middleWaypoints.length > 0 ? (middleWaypoints.length > 3 ? 'xxs' : 'xs') : markerSize;

    // Initial map props
    const initialDeltas = calculateDeltas(zoom);
    const fallbackCoordinate = useMemo(() => {
        const { latitude, longitude } = getDefaultCoordinates();
        return { latitude: Number(latitude), longitude: Number(longitude) };
    }, []);
    // Open on the whole trip: a region covering every stop (with margin), not just the first stop
    const [mapRegion, setMapRegion] = useState(() => {
        const stops = [origin, ...middleWaypoints.map(({ coordinate }) => coordinate), destination].filter(Boolean);
        if (stops.length < 2) {
            return { ...(origin ?? destination ?? fallbackCoordinate), latitudeDelta: initialDeltas, longitudeDelta: initialDeltas };
        }
        const lats = stops.map((stop) => stop.latitude);
        const lngs = stops.map((stop) => stop.longitude);
        const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
        return {
            latitude: (minLat + maxLat) / 2,
            longitude: (minLng + maxLng) / 2,
            // 1.6x leaves room for the markers and labels at the edges
            latitudeDelta: Math.max((maxLat - minLat) * 1.6, 0.01),
            longitudeDelta: Math.max((maxLng - minLng) * 1.6, 0.01),
        };
    });
    const [zoomLevel, setZoomLevel] = useState(calculateZoomLevel(initialDeltas));
    const markerOffset = calculateOffset(zoomLevel);
    const driverAssignedData = order.getAttribute('driver_assigned');
    let driverAssigned = null;
    try {
        driverAssigned = driverAssignedData ? new Driver(driverAssignedData) : null;
        // A driver who has never sent a location has no usable coordinates: skip the marker
        if (driverAssigned && !isValidCoordinate({ latitude: driverAssigned.latitude, longitude: driverAssigned.longitude })) {
            driverAssigned = null;
        }
    } catch (error) {
        driverAssigned = null;
    }

    const handleRegionChangeComplete = (region) => {
        setMapRegion(region);
        const newZoomLevel = calculateZoomLevel(region.latitudeDelta);
        setZoomLevel(newZoomLevel);
    };

    // Road directions come from Google's Directions API, which is billed per request (the map itself
    // is free). ShipCode's key only enables the Maps SDK, so directions are off unless explicitly
    // enabled; without them draw a dashed straight line between the stops (road routes from our
    // own OSRM later). A directions call without access retries forever and re-renders the screen.
    const numberedStops = Array.isArray(stops) ? stops.filter((stop) => isValidCoordinate(stop?.coordinate)) : [];
    const isNumbered = numberedStops.length >= 2;
    const numberedKey = JSON.stringify(numberedStops.map((stop) => [stop.coordinate.latitude, stop.coordinate.longitude]));
    const hasRoadRoute = isNumbered && Array.isArray(routeCoordinates) && routeCoordinates.length >= 2;
    // Android draws a custom marker view once when tracksViewChanges is off: keep it on until the SVG has rendered
    const [pinsDrawn, setPinsDrawn] = useState(false);
    useEffect(() => {
        setPinsDrawn(false);
        const timer = setTimeout(() => setPinsDrawn(true), 800);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [JSON.stringify((stops ?? []).map((stop) => [stop?.key, stop?.state]))]);
    const hasDirectionsKey = !isNumbered && Boolean(config('GOOGLE_MAPS_API_KEY')) && String(config('GOOGLE_DIRECTIONS_ENABLED')) === 'true';
    const straightRoute = useMemo(
        () =>
            isNumbered
                ? numberedStops.map((stop) => ({ latitude: Number(stop.coordinate.latitude), longitude: Number(stop.coordinate.longitude) }))
                : [origin, ...middleWaypoints.map(({ coordinate }) => coordinate), destination].filter(Boolean),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [JSON.stringify(origin), JSON.stringify(destination), middleWaypoints.length, numberedKey]
    );

    const fitToRoute = ({ coordinates }) => {
        if (!mapRef.current || !Array.isArray(coordinates) || coordinates.length === 0) return;
        // edgePadding is in dp: react-native-maps multiplies it by the screen density on Android
        mapRef.current.fitToCoordinates(coordinates, {
            edgePadding: { top: edgePaddingTop, right: edgePaddingRight, bottom: edgePaddingBottom, left: edgePaddingLeft },
            animated: true,
        });
    };

    // Fit the whole trip whenever the map is usable and whenever the stops change (they can arrive
    // after the first render). onMapReady doesn't fire reliably on every Android/map version, so
    // the map's first layout also counts as ready.
    const [mapUsable, setMapUsable] = useState(false);
    const routeKey = JSON.stringify(straightRoute);


    // Region covering every stop. Android applies initialRegion when the map finishes loading,
    // which can be after an early fit and would undo it, so the initial region itself is the trip.
    const tripRegion = useMemo(() => {
        if (straightRoute.length < 2) return null;
        const lats = straightRoute.map((stop) => stop.latitude);
        const lngs = straightRoute.map((stop) => stop.longitude);
        const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
        return {
            latitude: (minLat + maxLat) / 2,
            longitude: (minLng + maxLng) / 2,
            latitudeDelta: Math.max((maxLat - minLat) * 1.6, 0.01),
            longitudeDelta: Math.max((maxLng - minLng) * 1.6, 0.01),
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [routeKey]);
    const initialRegionRef = useRef(null);
    if (!initialRegionRef.current && tripRegion) {
        initialRegionRef.current = tripRegion;
    }
    useEffect(() => {
        if (!mapUsable || hasDirectionsKey || straightRoute.length < 2) return;
        const timer = setTimeout(() => {
            fitToRoute({ coordinates: straightRoute });
        }, 400);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapUsable, routeKey, hasDirectionsKey]);

    const focusDriver = ({ coordinates }) => {
        // Note: latitude and longitude should be derived from coordinates
        if (!mapRef.current || !isValidCoordinate(coordinates)) return;
        const { latitude, longitude } = coordinates;
        mapRef.current.animateToRegion(
            {
                latitude,
                longitude,
                latitudeDelta: initialDeltas,
                longitudeDelta: initialDeltas,
            },
            500
        );
    };

    return (
        <YStack flex={1} position='relative' overflow='hidden' width={width} height={height} {...props}>
            <MapView
                ref={mapRef}
                style={{ ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' }}
                initialRegion={initialRegionRef.current ?? mapRegion}
                onRegionChangeComplete={handleRegionChangeComplete}
                scrollEnabled={scrollEnabled}
                onMapReady={() => setMapUsable(true)}
                onMapLoaded={() => {
                    // Last word after Android applied initialRegion on load
                    if (!hasDirectionsKey && straightRoute.length > 1) fitToRoute({ coordinates: straightRoute });
                }}
                onLayout={(event) => {
                    if (event?.nativeEvent?.layout?.width > 0) setMapUsable(true);
                }}
                {...mapViewProps}
            >
                {driverAssigned && <DriverMarker driver={driverAssigned} onMovement={focusDriver} />}
                {isNumbered &&
                    numberedStops.map((stop) => (
                        <Marker key={stop.key} coordinate={stop.coordinate} anchor={{ x: 0.5, y: 1 }} tracksViewChanges={!pinsDrawn} zIndex={stop.state === 'now' ? 3 : stop.state === 'next' ? 2 : 1}>
                            <StopPin stop={stop} />
                        </Marker>
                    ))}
                {isNumbered && hasRoadRoute && <Polyline coordinates={routeCoordinates} strokeWidth={5} strokeColor='#F26B1D' lineCap='round' lineJoin='round' />}
                {isNumbered && !hasRoadRoute && <Polyline coordinates={straightRoute} strokeWidth={2} strokeColor='#F26B1D' lineDashPattern={[10, 8]} />}
                {!isNumbered && start && origin && start?.id !== 'driver' && (
                    <Marker coordinate={origin} centerOffset={markerOffset}>
                        <MarkerLabel icon={start?.id === 'driver' ? faTruck : null} label={formattedAddressFromPlace(start)} markerOffset={markerOffset} theme={theme} />
                        <LocationMarker size={markerSize} />
                    </Marker>
                )}
                {!isNumbered && middleWaypoints.map((waypoint, idx) => (
                    <Marker key={waypoint.id || idx} coordinate={waypoint.coordinate} centerOffset={markerOffset}>
                        <MarkerLabel label={waypoint.address} markerOffset={markerOffset} theme={theme} />
                        <LocationMarker size={markerSize} />
                    </Marker>
                ))}
                {!isNumbered && destination && (
                    <Marker coordinate={destination} centerOffset={markerOffset}>
                        <MarkerLabel label={formattedAddressFromPlace(end)} markerOffset={{ width: 0, height: 5 }} theme={theme} />
                        <LocationMarker size={markerSize} />
                    </Marker>
                )}

                {!isNumbered && origin && destination && !hasDirectionsKey && <Polyline coordinates={straightRoute} strokeWidth={3} strokeColor={theme['$blue-500'].val} lineDashPattern={[8, 6]} />}

                {origin && destination && hasDirectionsKey && (
                    <MapViewDirections
                        origin={origin}
                        destination={destination}
                        waypoints={middleWaypoints.map(({ coordinate }) => coordinate)}
                        apikey={config('GOOGLE_MAPS_API_KEY')}
                        strokeWidth={4}
                        strokeColor={theme['$blue-500'].val}
                        onReady={fitToRoute}
                    />
                )}
            </MapView>

            <YStack position='absolute' style={{ ...StyleSheet.absoluteFillObject }}>
                {children}
            </YStack>
        </YStack>
    );
};

// The map is decoration on cards and the order screen: if it fails, show a placeholder instead of crashing the screen
const LiveOrderRoute = (props) => (
    <MapErrorBoundary width={props.width} height={props.height}>
        <LiveOrderRouteMap {...props} />
    </MapErrorBoundary>
);

export default LiveOrderRoute;
