import { GoogleGenAI } from "@google/genai/node"
import { Router } from "express"

import { env } from "../config/env.js"

export const chatRouter = Router()

// General Chat Route
chatRouter.post("/general", async (req, res) => {
  try {
    const message =
      typeof req.body?.message === "string" ? req.body.message.trim() : ""

    if (!message) {
      return res.status(400).send({
        success: false,
        message: "Message is required!",
      })
    }

    const ai = new GoogleGenAI({ apiKey: env.geminiApiKey })
    const interaction = await ai.interactions.create({
      model: env.geminiModel,
      input: message,
    })

    res.status(200).send({
      success: true,
      message: interaction.output_text,
    })
  } catch (error) {
    console.error("General Chat Error:", error)

    res.status(500).send({
      success: false,
      message: "Something went wrong!",
    })
  }
})
