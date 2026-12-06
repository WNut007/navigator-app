// Jest only: the real package ships untranspiled ESM. Screens read the tab bar height from this context.
const React = require('react');
module.exports = {
    BottomTabBarHeightContext: React.createContext(undefined),
    createBottomTabNavigator: () => ({ Navigator: () => null, Screen: () => null }),
    useBottomTabBarHeight: () => 0,
};
