/*
 * node-sales-tax
 *
 * Copyright 2017, Valerian Saliou
 * Author: Valerian Saliou <valerian@valeriansaliou.name>
 */


"use strict";


exports.importRows = function(options, helpers) {
  var rows = helpers.readCsvFile(options.input);

  return rows.map(function(row) {
    return {
      country    : row.country,
      state      : row.state,
      postalCode : row.postalCode,
      city       : row.city,
      type       : row.type,
      rate       : helpers.parseRate(row.rate),
      currency   : row.currency,
      source     : row.source,
      effective  : row.effective,
      level      : options.level
    };
  });
};
