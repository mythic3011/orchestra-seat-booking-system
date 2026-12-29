/**
 * @file Venue.js
 * @description Venue model definition for performance locations with seat layout management
 * @author A: LI Ning 25127563d
 * @author B: SHEK chinhei 25017482d
 * @dependency sequelize
 * @see #config/database.js, #models/Performance.js, #utils/seatMapBuilder.js
 */

import { DataTypes } from "sequelize";
import sequelize from "#config/database.js";

/**
 * Venue model representing performance locations
 * Includes seat layout configuration and automatic seat map propagation to performances
 * Updates all associated performances when venue layout changes
 */
const Venue = sequelize.define(
  "Venue",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    name: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    address: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    capacity: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    facilities: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: [],
    },
    contact: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    status: {
      type: DataTypes.ENUM("active", "inactive", "maintenance"),
      defaultValue: "active",
      allowNull: false,
    },
    image: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    layout: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: {},
    },
  },
  {
    tableName: "venues",
    timestamps: true,
    hooks: {
      beforeUpdate: (venue, options) => {
        if (venue.changed("layout") && !options.transaction) {
          throw new Error("Venue layout updates require a transaction");
        }
      },
      afterUpdate: async (venue, options) => {
        if (venue.changed("layout")) {
          const { propagateVenueLayout } = await import("#services/performanceService.js");
          await propagateVenueLayout(venue, options.transaction);
        }
      }
    }
  }
);

export default Venue;
