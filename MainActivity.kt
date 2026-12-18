package com.example.pingpong

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.pingpong.ui.theme.PingPongTheme
import kotlinx.coroutines.delay
import kotlin.math.abs
import kotlin.random.Random

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        enableEdgeToEdge()

        setContent {
            PingPongTheme {
                PingPongApp()
            }
        }
    }
}

/*
 * ============================================
 * GAME MODE
 * ============================================
 */

enum class GameMode {
    PLAYER_VS_CPU,
    CPU_VS_CPU
}

/*
 * ============================================
 * MAIN APP
 * ============================================
 */

@Composable
fun PingPongApp() {

    var selectedMode by remember {
        mutableStateOf<GameMode?>(null)
    }

    if (selectedMode == null) {

        GameModeScreen(
            onPlayerVsCpu = {
                selectedMode = GameMode.PLAYER_VS_CPU
            },

            onCpuVsCpu = {
                selectedMode = GameMode.CPU_VS_CPU
            }
        )

    } else {

        PingPongGame(
            mode = selectedMode!!,

            onBack = {
                selectedMode = null
            }
        )
    }
}

/*
 * ============================================
 * GAME MODE SELECTION
 * ============================================
 */

@Composable
fun GameModeScreen(
    onPlayerVsCpu: () -> Unit,
    onCpuVsCpu: () -> Unit
) {

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF080808))
            .padding(24.dp),

        horizontalAlignment = Alignment.CenterHorizontally,

        verticalArrangement =
            Arrangement.Center
    ) {

        Text(
            text = "ðŸ“",
            fontSize = 70.sp
        )

        Spacer(
            modifier = Modifier.height(10.dp)
        )

        Text(
            text = "PING PONG",
            color = Color.White,
            fontSize = 36.sp,
            fontWeight = FontWeight.Black
        )

        Spacer(
            modifier = Modifier.height(8.dp)
        )

        Text(
            text = "Choose Game Mode",
            color = Color.Gray,
            fontSize = 18.sp
        )

        Spacer(
            modifier = Modifier.height(35.dp)
        )

        /*
         * PLAYER VS CPU
         */

        Button(
            onClick = onPlayerVsCpu,

            modifier = Modifier
                .fillMaxWidth()
                .height(70.dp),

            colors = ButtonDefaults.buttonColors(
                containerColor = Color(0xFF00BCD4),
                contentColor = Color.White
            ),

            shape = RoundedCornerShape(18.dp)
        ) {

            Text(
                text = "ðŸ§‘ PLAYER VS CPU ðŸ¤–",
                fontSize = 18.sp,
                fontWeight = FontWeight.Black
            )
        }

        Spacer(
            modifier = Modifier.height(18.dp)
        )

        /*
         * CPU VS CPU
         */

        Button(
            onClick = onCpuVsCpu,

            modifier = Modifier
                .fillMaxWidth()
                .height(70.dp),

            colors = ButtonDefaults.buttonColors(
                containerColor = Color(0xFFFF1744),
                contentColor = Color.White
            ),

            shape = RoundedCornerShape(18.dp)
        ) {

            Text(
                text = "ðŸ¤– CPU VS CPU ðŸ¤–",
                fontSize = 18.sp,
                fontWeight = FontWeight.Black
            )
        }

        Spacer(
            modifier = Modifier.height(30.dp)
        )

        Text(
            text = "Choose who should control the left paddle",
            color = Color.Gray,
            fontSize = 13.sp,
            textAlign = TextAlign.Center
        )
    }
}

/*
 * ============================================
 * PING PONG GAME
 * ============================================
 */

@Composable
fun PingPongGame(
    mode: GameMode,
    onBack: () -> Unit
) {

    /*
     * ========================================
     * LEFT PADDLE
     * ========================================
     */

    var leftPaddleY by remember {
        mutableFloatStateOf(0.5f)
    }

    /*
     * ========================================
     * RIGHT PADDLE
     * ========================================
     */

    var rightPaddleY by remember {
        mutableFloatStateOf(0.5f)
    }

    /*
     * ========================================
     * BALL
     * ========================================
     */

    var ballX by remember {
        mutableFloatStateOf(0.5f)
    }

    var ballY by remember {
        mutableFloatStateOf(0.5f)
    }

    var ballDX by remember {
        mutableFloatStateOf(0.006f)
    }

    var ballDY by remember {
        mutableFloatStateOf(0.004f)
    }

    /*
     * ========================================
     * SCORES
     * ========================================
     */

    var leftScore by remember {
        mutableIntStateOf(0)
    }

    var rightScore by remember {
        mutableIntStateOf(0)
    }

    /*
     * ========================================
     * GAME STATE
     * ========================================
     */

    var gameRunning by remember {
        mutableStateOf(true)
    }

    /*
     * ========================================
     * GAME LOOP
     * ========================================
     */

    LaunchedEffect(gameRunning, mode) {

        while (gameRunning) {

            delay(16)

            /*
             * MOVE BALL
             */

            ballX += ballDX
            ballY += ballDY

            /*
             * TOP WALL
             */

            if (ballY <= 0.02f) {

                ballY = 0.02f

                ballDY = abs(ballDY)
            }

            /*
             * BOTTOM WALL
             */

            if (ballY >= 0.98f) {

                ballY = 0.98f

                ballDY = -abs(ballDY)
            }

            /*
             * ====================================
             * LEFT PADDLE AI
             * ====================================
             *
             * Only active in CPU VS CPU mode.
             */

            if (mode == GameMode.CPU_VS_CPU) {

                val leftCpuSpeed = 0.0075f

                if (ballY < leftPaddleY) {

                    leftPaddleY -= leftCpuSpeed

                } else if (ballY > leftPaddleY) {

                    leftPaddleY += leftCpuSpeed
                }

                leftPaddleY = leftPaddleY.coerceIn(
                    0.12f,
                    0.88f
                )
            }

            /*
             * ====================================
             * RIGHT CPU
             * ====================================
             */

            val rightCpuSpeed = 0.008f

            if (ballY < rightPaddleY) {

                rightPaddleY -= rightCpuSpeed

            } else if (ballY > rightPaddleY) {

                rightPaddleY += rightCpuSpeed
            }

            rightPaddleY = rightPaddleY.coerceIn(
                0.12f,
                0.88f
            )

            /*
             * ====================================
             * LEFT PADDLE COLLISION
             * ====================================
             */

            if (
                ballDX < 0 &&
                ballX in 0.04f..0.08f &&
                ballY in
                (leftPaddleY - 0.12f)..
                (leftPaddleY + 0.12f)
            ) {

                ballX = 0.08f

                ballDX =
                    abs(ballDX) + 0.00015f

                ballDY +=
                    (ballY - leftPaddleY) * 0.01f
            }

            /*
             * ====================================
             * RIGHT PADDLE COLLISION
             * ====================================
             */

            if (
                ballDX > 0 &&
                ballX in 0.92f..0.96f &&
                ballY in
                (rightPaddleY - 0.12f)..
                (rightPaddleY + 0.12f)
            ) {

                ballX = 0.92f

                ballDX =
                    -abs(ballDX) - 0.00015f

                ballDY +=
                    (ballY - rightPaddleY) * 0.01f
            }

            /*
             * ====================================
             * RIGHT PLAYER SCORES
             * ====================================
             */

            if (ballX < -0.02f) {

                rightScore++

                ballX = 0.5f
                ballY = 0.5f

                ballDX = 0.006f

                ballDY =
                    if (Random.nextBoolean()) {
                        0.004f
                    } else {
                        -0.004f
                    }
            }

            /*
             * ====================================
             * LEFT PLAYER SCORES
             * ====================================
             */

            if (ballX > 1.02f) {

                leftScore++

                ballX = 0.5f
                ballY = 0.5f

                ballDX = -0.006f

                ballDY =
                    if (Random.nextBoolean()) {
                        0.004f
                    } else {
                        -0.004f
                    }
            }
        }
    }

    /*
     * ============================================
     * SCREEN
     * ============================================
     */

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF080808))
            .padding(16.dp),

        horizontalAlignment =
            Alignment.CenterHorizontally
    ) {

        /*
         * TITLE
         */

        Text(
            text =
                if (mode == GameMode.PLAYER_VS_CPU) {
                    "ðŸ“ PLAYER VS CPU"
                } else {
                    "ðŸ¤– CPU VS CPU"
                },

            color = Color.White,

            fontSize = 28.sp,

            fontWeight =
                FontWeight.Black,

            textAlign =
                TextAlign.Center
        )

        Spacer(
            modifier = Modifier.height(8.dp)
        )

        /*
         * SCORE
         */

        Row(
            modifier = Modifier.fillMaxWidth(),

            horizontalArrangement =
                Arrangement.SpaceEvenly,

            verticalAlignment =
                Alignment.CenterVertically
        ) {

            Column(
                horizontalAlignment =
                    Alignment.CenterHorizontally
            ) {

                Text(
                    text =
                        if (
                            mode ==
                            GameMode.PLAYER_VS_CPU
                        ) {
                            "ðŸ§‘ YOU"
                        } else {
                            "ðŸ”µ CPU 1"
                        },

                    color = Color.Cyan,

                    fontSize = 17.sp,

                    fontWeight =
                        FontWeight.Bold
                )

                Text(
                    text =
                        leftScore.toString(),

                    color = Color.White,

                    fontSize = 40.sp,

                    fontWeight =
                        FontWeight.Black
                )
            }

            Text(
                text = "VS",

                color = Color.Gray,

                fontSize = 18.sp,

                fontWeight =
                    FontWeight.Bold
            )

            Column(
                horizontalAlignment =
                    Alignment.CenterHorizontally
            ) {

                Text(
                    text = "ðŸ¤– CPU",

                    color = Color.Red,

                    fontSize = 17.sp,

                    fontWeight =
                        FontWeight.Bold
                )

                Text(
                    text =
                        rightScore.toString(),

                    color = Color.White,

                    fontSize = 40.sp,

                    fontWeight =
                        FontWeight.Black
                )
            }
        }

        Spacer(
            modifier = Modifier.height(10.dp)
        )

        /*
         * ========================================
         * GAME BOARD
         * ========================================
         */

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(500.dp)
                .background(
                    color = Color(0xFF101010),

                    shape =
                        RoundedCornerShape(20.dp)
                )
                .then(
                    if (
                        mode ==
                        GameMode.PLAYER_VS_CPU
                    ) {

                        Modifier.pointerInput(Unit) {

                            detectDragGestures {
                                    change,
                                    dragAmount ->

                                change.consume()

                                val screenHeight =
                                    size.height.toFloat()

                                leftPaddleY +=
                                    dragAmount.y /
                                            screenHeight

                                leftPaddleY =
                                    leftPaddleY.coerceIn(
                                        0.12f,
                                        0.88f
                                    )
                            }
                        }

                    } else {

                        Modifier
                    }
                )
        ) {

            Canvas(
                modifier =
                    Modifier.fillMaxSize()
            ) {

                val width = size.width
                val height = size.height

                /*
                 * CENTER LINE
                 */

                val dashHeight = 25f
                val gap = 20f

                var y = 0f

                while (y < height) {

                    drawRect(
                        color =
                            Color(0xFF333333),

                        topLeft =
                            Offset(
                                width / 2f,
                                y
                            ),

                        size =
                            Size(
                                4f,
                                dashHeight
                            )
                    )

                    y +=
                        dashHeight +
                                gap
                }

                /*
                 * LEFT PADDLE
                 */

                drawRoundRect(
                    color =
                        Color.Cyan,

                    topLeft =
                        Offset(
                            width * 0.04f,

                            height *
                                    (leftPaddleY - 0.12f)
                        ),

                    size =
                        Size(
                            width * 0.045f,
                            height * 0.24f
                        ),

                    cornerRadius =
                        CornerRadius(
                            20f,
                            20f
                        )
                )

                /*
                 * RIGHT PADDLE
                 */

                drawRoundRect(
                    color =
                        Color.Red,

                    topLeft =
                        Offset(
                            width * 0.915f,

                            height *
                                    (rightPaddleY - 0.12f)
                        ),

                    size =
                        Size(
                            width * 0.045f,
                            height * 0.24f
                        ),

                    cornerRadius =
                        CornerRadius(
                            20f,
                            20f
                        )
                )

                /*
                 * BALL GLOW
                 */

                drawCircle(
                    color =
                        Color(0x55FFFFFF),

                    radius = 22f,

                    center =
                        Offset(
                            width * ballX,
                            height * ballY
                        )
                )

                /*
                 * BALL
                 */

                drawCircle(
                    color =
                        Color.White,

                    radius = 10f,

                    center =
                        Offset(
                            width * ballX,
                            height * ballY
                        )
                )
            }
        }

        Spacer(
            modifier = Modifier.height(10.dp)
        )

        /*
         * INSTRUCTIONS
         */

        Text(
            text =
                if (
                    mode ==
                    GameMode.PLAYER_VS_CPU
                ) {
                    "ðŸ‘† DRAG UP / DOWN TO MOVE"
                } else {
                    "ðŸ¤– BOTH PLAYERS ARE COMPUTER CONTROLLED"
                },

            color = Color.LightGray,

            fontSize = 13.sp,

            fontWeight =
                FontWeight.Bold,

            textAlign =
                TextAlign.Center
        )

        Spacer(
            modifier = Modifier.height(8.dp)
        )

        /*
         * RESTART
         */

        Button(
            onClick = {

                leftScore = 0
                rightScore = 0

                leftPaddleY = 0.5f
                rightPaddleY = 0.5f

                ballX = 0.5f
                ballY = 0.5f

                ballDX =
                    if (Random.nextBoolean()) {
                        0.006f
                    } else {
                        -0.006f
                    }

                ballDY =
                    if (Random.nextBoolean()) {
                        0.004f
                    } else {
                        -0.004f
                    }

                gameRunning = true
            },

            modifier =
                Modifier
                    .fillMaxWidth()
                    .height(52.dp),

            colors =
                ButtonDefaults.buttonColors(
                    containerColor =
                        Color(0xFF7C4DFF),

                    contentColor =
                        Color.White
                ),

            shape =
                RoundedCornerShape(15.dp)
        ) {

            Text(
                text =
                    "ðŸ”„ RESTART",

                fontSize = 16.sp,

                fontWeight =
                    FontWeight.Black
            )
        }

        Spacer(
            modifier = Modifier.height(8.dp)
        )

        /*
         * CHANGE MODE
         */

        Button(
            onClick = onBack,

            modifier =
                Modifier
                    .fillMaxWidth()
                    .height(50.dp),

            colors =
                ButtonDefaults.buttonColors(
                    containerColor =
                        Color(0xFF333333),

                    contentColor =
                        Color.White
                ),

            shape =
                RoundedCornerShape(15.dp)
        ) {

            Text(
                text =
                    "âš™ï¸ CHANGE GAME MODE",

                fontWeight =
                    FontWeight.Bold
            )
        }
    }
}