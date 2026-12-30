import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import * as tf from "@tensorflow/tfjs";
import { BasicPitch } from "@spotify/basic-pitch";

/**
 * Load the Basic Pitch model from `public/model` without fetching a URL.
 * `tf.loadGraphModel` normally expects HTTP(S) or tfjs-node's file handler;
 * this small IOHandler reads model.json and the weight shard directly.
 */
export async function loadBasicPitchFromDisk(modelDir = resolve("public/model")): Promise<BasicPitch> {
  const modelJson = JSON.parse(readFileSync(join(modelDir, "model.json"), "utf8"));
  const weightBuffers = modelJson.weightsManifest.flatMap((group: { paths: string[] }) =>
    group.paths.map((file: string) => readFileSync(join(modelDir, file))),
  );
  const weightData = Buffer.concat(weightBuffers);
  const weightSpecs = modelJson.weightsManifest.flatMap(
    (group: { weights: unknown[] }) => group.weights,
  );

  const handler: tf.io.IOHandler = {
    load: async () => ({
      modelTopology: modelJson.modelTopology,
      format: modelJson.format,
      generatedBy: modelJson.generatedBy,
      convertedBy: modelJson.convertedBy,
      weightSpecs,
      weightData: weightData.buffer.slice(
        weightData.byteOffset,
        weightData.byteOffset + weightData.byteLength,
      ) as ArrayBuffer,
    }),
  };

  const graphModel = await tf.loadGraphModel(handler);
  // BasicPitch's published typings expect a Promise<GraphModel>; this cast only
  // bridges the two TensorFlow.js type instances used by its declaration.
  return new BasicPitch(graphModel as unknown as ConstructorParameters<typeof BasicPitch>[0]);
}
