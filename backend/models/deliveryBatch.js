"use strict";

const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class DeliveryBatch extends Model {
    static associate(models) {
      this.hasMany(models.Shipping, {
        foreignKey: "delivery_batch_id",
        as: "shippings",
      });
    }
  }

  DeliveryBatch.init(
    {
      delivery_date: {
        type: DataTypes.DATEONLY,
        allowNull: false,
      },
      batch_number: {
        type: DataTypes.INTEGER,
        allowNull: false,
        validate: {
          min: 1,
          max: 2,
          isInt: true,
        },
      },
      wave_number: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1,
        validate: {
          min: 1,
          isInt: true,
        },
      },
      start_time: {
        type: DataTypes.STRING(10),
        allowNull: true,
      },
      end_time: {
        type: DataTypes.STRING(10),
        allowNull: true,
      },
      capacity: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 10,
        validate: {
          min: 1,
          isInt: true,
        },
      },
      wave_started_at: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      dispatch_trigger: {
        type: DataTypes.ENUM("timer_30m", "quota_full", "shift_close"),
        allowNull: true,
      },
      status: {
        type: DataTypes.ENUM("collecting", "ready", "waiting_courier", "dispatching", "done"),
        allowNull: false,
        defaultValue: "collecting",
      },
    },
    {
      sequelize,
      modelName: "DeliveryBatch",
      tableName: "DeliveryBatches",
      timestamps: true,
    }
  );

  return DeliveryBatch;
};
