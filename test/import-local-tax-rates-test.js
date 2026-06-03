/*
 * node-sales-tax
 *
 * Copyright 2017, Valerian Saliou
 * Author: Valerian Saliou <valerian@valeriansaliou.name>
 */


"use strict";


var assert = require("assert");
var child_process = require("child_process");
var fs = require("fs");
var os = require("os");
var path = require("path");


describe("import-local-tax-rates", function() {
  var projectRoot = path.resolve(__dirname, "..");
  var importerPath = path.join(
    projectRoot, "scripts", "import-local-tax-rates.js"
  );
  var fixturePath = path.join(__dirname, "fixtures", "local-tax");

  function createOutputFile() {
    var temporaryDirectory = fs.mkdtempSync(
      path.join(os.tmpdir(), "sales-tax-local-import-")
    );
    var outputPath = path.join(temporaryDirectory, "sales_tax_rates.json");

    fs.writeFileSync(outputPath, JSON.stringify({
      US : {
        type     : "none",
        currency : "USD",
        rate     : 0,

        states : {
          CA : {
            type : "vat",
            rate : 0.0825
          },

          NC : {
            type : "vat",
            rate : 0.0475
          }
        }
      }
    }, null, 2));

    return outputPath;
  }

  function createCsvFile(contents) {
    var temporaryDirectory = fs.mkdtempSync(
      path.join(os.tmpdir(), "sales-tax-local-import-csv-")
    );
    var inputPath = path.join(temporaryDirectory, "input.csv");

    fs.writeFileSync(inputPath, contents);

    return inputPath;
  }

  function runImporter(args) {
    var result = child_process.spawnSync(
      process.execPath,
      [importerPath].concat(args),
      {
        cwd      : projectRoot,
        encoding : "utf8"
      }
    );

    if (result.status !== 0) {
      var error = new Error(
        "Importer failed: " + (result.stderr || result.stdout)
      );

      error.stdout = result.stdout;
      error.stderr = result.stderr;

      throw error;
    }

    return result.stdout;
  }

  function assertImporterFails(args, message) {
    assert.throws(
      function() {
        runImporter(args);
      },
      function(error) {
        return (
          error.message.indexOf(message) !== -1 ||
            ((error.stderr || "") + "").indexOf(message) !== -1
        );
      },
      "Importer should fail with: " + message
    );
  }

  it("should import generic CSV local tax rows deterministically", function() {
    var outputPath = createOutputFile();

    var summary = runImporter([
      "--source", "generic-csv",
      "--input", path.join(fixturePath, "generic-us-local.csv"),
      "--output", outputPath
    ]);

    var taxRates = JSON.parse(fs.readFileSync(outputPath, "utf8"));
    var sanFrancisco = (
      taxRates.US.states.CA.postalCodes["94107"].cities["SAN FRANCISCO"]
    );

    assert.ok(
      summary.indexOf("Imported rows: 1") !== -1,
      "Summary should include imported row count"
    );

    assert.equal(
      sanFrancisco.rate, 0.01, "San Francisco rate should be imported"
    );

    assert.equal(
      sanFrancisco.source, "fixture-generic", "Source should be imported"
    );

    assert.deepEqual(
      Object.keys(taxRates.US.states.CA.postalCodes),
      ["94107"],
      "Postal code keys should be deterministic"
    );
  });

  it("should trim generic CSV local tax location fields", function() {
    var inputPath = createCsvFile(
      "country,state,postalCode,city,type,rate,source,effective\n" +
        " us , ca , 94107 , San Francisco ,local_sales_tax,0.0100,fixture,2026-04-01\n"
    );
    var outputPath = createOutputFile();

    runImporter([
      "--source", "generic-csv",
      "--input", inputPath,
      "--output", outputPath
    ]);

    var taxRates = JSON.parse(fs.readFileSync(outputPath, "utf8"));

    assert.equal(
      taxRates.US.states.CA.postalCodes["94107"].cities["SAN FRANCISCO"].rate,
      0.01,
      "Location fields should be trimmed and normalized"
    );
  });

  it("should import generic CSV state tax rows deterministically", function() {
    var outputPath = createOutputFile();

    var summary = runImporter([
      "--source", "generic-csv",
      "--level", "state",
      "--input", path.join(fixturePath, "generic-state-tax.csv"),
      "--output", outputPath
    ]);

    var taxRates = JSON.parse(fs.readFileSync(outputPath, "utf8"));
    var victoria = taxRates.AU.states.VIC;

    assert.ok(
      summary.indexOf("Imported rows: 1") !== -1,
      "Summary should include imported row count"
    );

    assert.equal(
      taxRates.AU.currency, "AUD", "Country currency should be imported"
    );

    assert.equal(
      victoria.rate, 0.1, "Victoria state rate should be imported"
    );

    assert.equal(
      victoria.type, "gst", "Victoria state type should be imported"
    );

    assert.equal(
      victoria.source, "fixture-state", "Victoria source should be imported"
    );
  });

  it("should preserve existing generic CSV state tax type when row type is empty", function() {
    var inputPath = createCsvFile(
      "country,state,type,rate,currency,source,effective\n" +
        "US,CA,,0.09,USD,fixture-state,2026-04-01\n"
    );
    var outputPath = createOutputFile();

    runImporter([
      "--source", "generic-csv",
      "--level", "state",
      "--input", inputPath,
      "--output", outputPath
    ]);

    var taxRates = JSON.parse(fs.readFileSync(outputPath, "utf8"));

    assert.equal(
      taxRates.US.states.CA.type, "vat", "Existing state type should be preserved"
    );
  });

  it("should fail when generic CSV state row creates a new state without type", function() {
    var inputPath = createCsvFile(
      "country,state,type,rate,currency,source,effective\n" +
        "AU,VIC,,0.1,AUD,fixture-state,2026-04-01\n"
    );

    assertImporterFails([
      "--source", "generic-csv",
      "--level", "state",
      "--input", inputPath,
      "--output", createOutputFile()
    ], "Missing type for new state tax row");
  });

  it("should fail when generic CSV state row is missing state", function() {
    var inputPath = createCsvFile(
      "country,state,type,rate,currency,source,effective\n" +
        "AU,,gst,0.1,AUD,fixture,2026-04-01\n"
    );

    assertImporterFails([
      "--source", "generic-csv",
      "--level", "state",
      "--input", inputPath,
      "--output", createOutputFile()
    ], "Missing country or state");
  });

  it("should fail when generic CSV level is unknown", function() {
    assertImporterFails([
      "--source", "generic-csv",
      "--level", "postcode",
      "--input", path.join(fixturePath, "generic-us-local.csv"),
      "--output", createOutputFile()
    ], "Unknown generic CSV level: postcode");
  });

  it("should import Streamlined Sales Tax rate and boundary rows", function() {
    var outputPath = createOutputFile();

    var summary = runImporter([
      "--source", "streamlined-sales-tax",
      "--rate-file", path.join(fixturePath, "streamlined-rate.csv"),
      "--boundary-file", path.join(fixturePath, "streamlined-boundary.csv"),
      "--output", outputPath
    ]);

    var taxRates = JSON.parse(fs.readFileSync(outputPath, "utf8"));
    var chapelHill = (
      taxRates.US.states.NC.postalCodes["27514"].cities["CHAPEL HILL"]
    );

    assert.ok(
      summary.indexOf("Imported rows: 1") !== -1,
      "Summary should include imported row count"
    );

    assert.equal(
      chapelHill.rate, 0.03, "Chapel Hill local rate should be imported"
    );

    assert.equal(
      chapelHill.details.length, 2, "Chapel Hill should have 2 components"
    );

    assert.equal(
      chapelHill.details[0].type, "county", "First component should be county"
    );

    assert.equal(
      chapelHill.details[1].type, "city", "Second component should be city"
    );
  });

  it("should fail when output path is missing", function() {
    assertImporterFails([
      "--source", "generic-csv",
      "--input", path.join(fixturePath, "generic-us-local.csv")
    ], "Missing --output");
  });

  it("should fail when source is unknown", function() {
    assertImporterFails([
      "--source", "unknown",
      "--output", createOutputFile()
    ], "Unknown source: unknown");
  });

  it("should fail when generic CSV row is missing required location fields", function() {
    var inputPath = createCsvFile(
      "country,state,postalCode,city,type,rate,source,effective\n" +
        "US,CA,,San Francisco,local_sales_tax,0.0100,fixture,2026-04-01\n"
    );

    assertImporterFails([
      "--source", "generic-csv",
      "--input", inputPath,
      "--output", createOutputFile()
    ], "Missing country, state, postalCode or city");
  });

  it("should fail when generic CSV row contains an invalid rate", function() {
    var inputPath = createCsvFile(
      "country,state,postalCode,city,type,rate,source,effective\n" +
        "US,CA,94107,San Francisco,local_sales_tax,INVALID,fixture,2026-04-01\n"
    );

    assertImporterFails([
      "--source", "generic-csv",
      "--input", inputPath,
      "--output", createOutputFile()
    ], "Invalid rate: INVALID");
  });

  it("should fail when Streamlined Sales Tax boundary row has no matching rates", function() {
    assertImporterFails([
      "--source", "streamlined-sales-tax",
      "--rate-file", path.join(fixturePath, "streamlined-rate.csv"),
      "--boundary-file", path.join(
        fixturePath, "streamlined-boundary-unmatched.csv"
      ),
      "--output", createOutputFile()
    ], "Missing rates for jurisdiction: 99999");
  });
});
