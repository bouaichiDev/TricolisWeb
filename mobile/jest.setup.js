/* Modules natifs remplacés par les doublures fournies par leurs auteurs. */
jest.mock('@react-native-community/netinfo', () => require('@react-native-community/netinfo/jest/netinfo-mock.js'))
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default)
