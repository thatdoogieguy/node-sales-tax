/*
 * node-sales-tax
 *
 * Copyright 2017, Valerian Saliou
 * Author: Valerian Saliou <valerian@valeriansaliou.name>
 */


"use strict";


exports.importRows = function(options, helpers) {
  var rateRows = helpers.readCsvFile(options.rateFile);
  var boundaryRows = helpers.readCsvFile(options.boundaryFile);
  var ratesByJurisdiction = {};

  rateRows.forEach(function(row) {
    var jurisdictionCode = row.jurisdictionCode;

    if (!ratesByJurisdiction[jurisdictionCode]) {
      ratesByJurisdiction[jurisdictionCode] = [];
    }

    ratesByJurisdiction[jurisdictionCode].push({
      type      : row.type,
      rate      : helpers.parseRate(row.rate),
      source    : row.source,
      effective : row.effective
    });
  });

  return boundaryRows.map(function(row) {
    var details = ratesByJurisdiction[row.jurisdictionCode] || [];
    var rate = 0.00;

    if (details.length === 0) {
      throw new Error(
        "Missing rates for jurisdiction: " + row.jurisdictionCode
      );
    }

    details.forEach(function(detail) {
      rate += detail.rate;
    });

    return {
      country    : options.country || "US",
      state      : row.state,
      postalCode : row.postalCode,
      city       : row.city,
      type       : "local_sales_tax",
      rate       : helpers.parseRate(rate),
      details    : details.map(function(detail) {
        return {
          type : detail.type,
          rate : detail.rate
        };
      }),
      source    : details[0] && details[0].source,
      effective : details[0] && details[0].effective
    };
  });
};
