#!/usr/bin/env node

/*
 * node-sales-tax
 *
 * Copyright 2017, Valerian Saliou
 * Author: Valerian Saliou <valerian@valeriansaliou.name>
 */


"use strict";


var fs = require("fs");
var path = require("path");


var importers = {
  "generic-csv" : require("./importers/generic_csv"),
  "streamlined-sales-tax" : require("./importers/streamlined_sales_tax")
};


function parseArguments(argv) {
  var options = {};

  for (var i = 0; i < argv.length; i += 2) {
    var key = argv[i];
    var value = argv[i + 1];

    if (!key || key.indexOf("--") !== 0) {
      throw new Error("Invalid argument: " + key);
    }

    options[key.slice(2).replace(/-([a-z])/g, function(match, letter) {
      return letter.toUpperCase();
    })] = value;
  }

  return options;
}


function parseRate(value) {
  var rate = parseFloat(value);

  if (isNaN(rate) === true) {
    throw new Error("Invalid rate: " + value);
  }

  return parseFloat(rate.toFixed(6));
}


function parseCsv(text) {
  var rows = [];
  var row = [];
  var value = "";
  var inQuotes = false;

  for (var i = 0; i < text.length; i++) {
    var character = text[i];
    var nextCharacter = text[i + 1];

    if (character === "\"" && inQuotes === true && nextCharacter === "\"") {
      value += "\"";
      i++;
    } else if (character === "\"") {
      inQuotes = !inQuotes;
    } else if (character === "," && inQuotes === false) {
      row.push(value);
      value = "";
    } else if ((character === "\n" || character === "\r") &&
        inQuotes === false) {
      if (character === "\r" && nextCharacter === "\n") {
        i++;
      }

      row.push(value);
      value = "";

      if (row.length > 1 || row[0] !== "") {
        rows.push(row);
      }

      row = [];
    } else {
      value += character;
    }
  }

  if (value || row.length) {
    row.push(value);
    rows.push(row);
  }

  return rows;
}


function normalizeCode(value) {
  return (((value || "") + "").trim().toUpperCase());
}


function normalizeText(value) {
  return (((value || "") + "").trim());
}


function readCsvFile(filePath) {
  var rows = parseCsv(fs.readFileSync(filePath, "utf8"));
  var headers = rows.shift() || [];

  return rows.map(function(row) {
    var rowObject = {};

    headers.forEach(function(header, index) {
      rowObject[header] = row[index] || "";
    });

    return rowObject;
  });
}


function ensureCountryTaxPath(taxRates, row) {
  var country = normalizeCode(row.country);

  if (!country) {
    throw new Error("Missing country");
  }

  if (!taxRates[country]) {
    taxRates[country] = {
      type     : "none",
      currency : null,
      rate     : 0
    };
  }

  if (row.currency && !taxRates[country].currency) {
    taxRates[country].currency = row.currency;
  }

  if (!taxRates[country].states) {
    taxRates[country].states = {};
  }

  return taxRates[country];
}


function ensureStateTaxPath(taxRates, row) {
  var state = normalizeCode(row.state);
  var countryTax = ensureCountryTaxPath(taxRates, row);

  if (!state) {
    throw new Error("Missing country or state");
  }

  if (!countryTax.states[state]) {
    countryTax.states[state] = {
      type : "none",
      rate : 0
    };
  }

  return countryTax.states[state];
}


function ensureLocalTaxPath(taxRates, row) {
  var postalCode = normalizeText(row.postalCode);
  var city = normalizeCode(row.city);
  var stateTax = ensureStateTaxPath(taxRates, row);

  if (!postalCode || !city) {
    throw new Error("Missing country, state, postalCode or city");
  }

  if (!stateTax.postalCodes) {
    stateTax.postalCodes = {};
  }

  if (!stateTax.postalCodes[postalCode]) {
    stateTax.postalCodes[postalCode] = {};
  }

  if (!stateTax.postalCodes[postalCode].cities) {
    stateTax.postalCodes[postalCode].cities = {};
  }

  return stateTax.postalCodes[postalCode].cities[city] = {};
}


function mergeRows(taxRates, rows) {
  rows.forEach(function(row) {
    var level = row.level || "postal-code";
    var taxNode;

    if (level === "state") {
      var state = normalizeCode(row.state);
      var countryTax = ensureCountryTaxPath(taxRates, row);
      var existingStateTax = countryTax.states[state];

      if (!state) {
        throw new Error("Missing country or state");
      }

      if (!row.type && !existingStateTax) {
        throw new Error("Missing type for new state tax row");
      }

      taxNode = ensureStateTaxPath(taxRates, row);
    } else if (level === "postal-code") {
      taxNode = ensureLocalTaxPath(taxRates, row);
    } else {
      throw new Error("Unknown generic CSV level: " + level);
    }

    taxNode.rate = parseRate(row.rate);
    taxNode.type = row.type || taxNode.type || "local_sales_tax";

    if (row.details && row.details.length) {
      taxNode.details = row.details;
    }

    if (row.source) {
      taxNode.source = row.source;
    }

    if (row.effective) {
      taxNode.effective = row.effective;
    }
  });
}


function sortDeep(value) {
  if (Array.isArray(value)) {
    return value.map(sortDeep);
  }

  if (value && typeof value === "object") {
    var sortedObject = {};

    Object.keys(value).sort().forEach(function(key) {
      sortedObject[key] = sortDeep(value[key]);
    });

    return sortedObject;
  }

  return value;
}


function run() {
  var options = parseArguments(process.argv.slice(2));
  var importer = importers[options.source];

  if (!importer) {
    throw new Error("Unknown source: " + options.source);
  }

  if (!options.output) {
    throw new Error("Missing --output");
  }

  var taxRates = {};

  if (fs.existsSync(options.output)) {
    taxRates = JSON.parse(fs.readFileSync(options.output, "utf8"));
  }

  var rows = importer.importRows(options, {
    parseRate   : parseRate,
    readCsvFile : readCsvFile
  });

  mergeRows(taxRates, rows);

  fs.writeFileSync(
    options.output,
    JSON.stringify(sortDeep(taxRates), null, 2) + "\n"
  );

  process.stdout.write("Rows read: " + rows.length + "\n");
  process.stdout.write("Imported rows: " + rows.length + "\n");
  process.stdout.write("Output: " + path.resolve(options.output) + "\n");
}


if (require.main === module) {
  try {
    run();
  } catch (error) {
    process.stderr.write((error && error.message) + "\n");
    process.exit(1);
  }
}


exports.parseCsv = parseCsv;
exports.parseArguments = parseArguments;
exports.mergeRows = mergeRows;
