Options[ToDataURL] = {
   "ImageFormat" -> "SVG", (* CHANGED DEFAULT TO SVG *)
   "JPEGQuality" -> 85
};

ToDataURL[imageData_, opts : OptionsPattern[]] :=
  Module[{
    imageFormat = OptionValue[ToDataURL, "ImageFormat"],
    jpegQuality = OptionValue[ToDataURL, "JPEGQuality"],
    base64String,
    mimeType
  },
    If[imageData === Null, Return[Null]];

    (* Check if the imageData is a recognized graphical/image type. *)
    (* This list defines what types ToDataURL *attempts* to convert. *)
    If[!(
          Head[imageData] === Graphics ||
          Head[imageData] === Graphics3D ||
          Head[imageData] === Image ||
          Head[imageData] === TableView ||
          (SymbolQ[Head[imageData]] && System`Context[Head[imageData]] === "System`" && StringEndsQ[ToString[Head[imageData]], "Plot"]) ||
          (SymbolQ[Head[imageData]] && System`Context[Head[imageData]] === "System`" && StringEndsQ[ToString[Head[imageData]], "Chart"]) ||
          (SymbolQ[Head[imageData]] && System`Context[Head[imageData]] === "System`" && StringEndsQ[ToString[Head[imageData]], "Diagram"]) ||
          (SymbolQ[Head[imageData]] === "System`" && StringEndsQ[ToString[Head[imageData]], "Graph"]) ||
          (SymbolQ[Head[imageData]] === "System`" && StringEndsQ[ToString[Head[imageData]], "Mesh"]) ||
          (SymbolQ[Head[imageData]] === "System`" && StringEndsQ[ToString[Head[imageData]], "MoleculePlot"]) ||
          (SymbolQ[Head[imageData]] === "System`" && StringEndsQ[ToString[Head[imageData]], "Map"])
        ),
        Return[Null]; (* If it's not a recognized graphic type, return Null *)
    ];

    Switch[imageFormat,
      "JPEG",
      mimeType = "image/jpeg";
      base64String = ExportString[imageData, {"Base64", "JPEG"}, ImageEncoding -> {"Quality" -> jpegQuality}];,

      "PNG",
      mimeType = "image/png";
      base64String = ExportString[imageData, {"Base64", "PNG"}];,

      "GIF",
      mimeType = "image/gif";
      base64String = ExportString[imageData, {"Base64", "GIF"}];,

      "SVG",
      mimeType = "image/svg+xml";
      base64String = ExportString[imageData, {"Base64", "SVG"}];,

      _,
      Message[ToDataURL::fmt, imageFormat];
      mimeType = "image/svg+xml"; (* Default to SVG if unknown format requested *)
      base64String = ExportString[imageData, {"Base64", "SVG"}];
    ];
    "data:" <> mimeType <> ";base64," <> base64String
  ];

ToDataURL::fmt = "Unknown image format `1`. Defaulting to SVG."; (* UPDATED MESSAGE *)

pimg[imageData_, opts : OptionsPattern[]] :=
  (
    Module[{dataURLResult = ToDataURL[imageData, opts]},
      If[Head[dataURLResult] === String && StringStartsQ[dataURLResult, "data:"],
        Print[dataURLResult], (* Print the Data URL if conversion was successful *)
        Print["(pimg: Input was not a displayable graphic or image; original type: ", Head[imageData], ")"] (* Informative message for non-graphic inputs *)
      ];
      imageData (* IMPORTANT: Returns the original input imageData as requested *)
    ]
  );